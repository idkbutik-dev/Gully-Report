import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

const CATEGORY_ISSUE_MAP: Record<string, string[]> = {
  electricity: [
    'Repeated power outage',
    'Low voltage / fluctuation',
    'Transformer trip',
    'Street phase down',
    'Frequent breaker trips',
  ],
  water: [
    'No water supply',
    'Low water pressure',
    'Discolored / murky water',
    'Pipeline leak',
    'Missed supply schedule',
  ],
  internet: [
    'Mobile signal dead spot',
    'Broadband / fiber outage',
    'Frequent packet drops',
    'Extreme peak-hour slowdown',
    'Call drop corridor',
  ],
  public_services: [
    'Streetlights out',
    'Drainage overflow / waterlogging',
    'Uncollected waste',
    'Severe road damage',
    'Unsafe crossing / signage',
  ],
};

const VALID_CATEGORIES = Object.keys(CATEGORY_ISSUE_MAP);
const VALID_SEVERITIES = ['low', 'medium', 'high', 'critical'] as const;
const VALID_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_BASE64_LENGTH = 5_000_000; // ~3.7 MB decoded max

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function handleGeminiError(res: express.Response, err: unknown, fallbackMessage: string) {
  const msg = err instanceof Error ? err.message : String(err);
  console.error('Gemini endpoint error:', msg);
  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
    res.status(429).json({
      error: 'AI quota or rate limit reached. You can continue using the app normally.',
    });
    return;
  }
  if (msg.includes('PERMISSION_DENIED') || msg.includes('403') || msg.includes('API_KEY_INVALID')) {
    res.status(503).json({
      error: 'AI service key is unavailable. Please check Settings > Secrets. The app still works normally.',
    });
    return;
  }
  res.status(502).json({ error: fallbackMessage });
}

function clampString(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, max);
}

function clampNumber(value: unknown, min: number, max: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '6mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  /**
   * 1. Smart Report (extends existing /api/analyze-photo endpoint)
   * Accepts a description in any language (including Hinglish and Kannada)
   * and/or an optional photo. Suggests category, exact issueType, severity,
   * and a one-line English summary.
   */
  app.post('/api/analyze-photo', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Smart report suggestions are currently unavailable. Please fill the fields manually.',
      });
      return;
    }

    const body = req.body as {
      imageBase64?: unknown;
      mimeType?: unknown;
      description?: unknown;
    } | undefined;

    const rawBase64 = typeof body?.imageBase64 === 'string' ? body.imageBase64.trim() : '';
    const mimeType = typeof body?.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : '';
    const description = clampString(body?.description, 600);

    const hasPhoto = rawBase64.length > 0;
    const hasDescription = description.length >= 3;

    if (!hasPhoto && !hasDescription) {
      res.status(400).json({
        error: 'Add a description (in any language) or upload a photo to get suggestions.',
      });
      return;
    }

    let cleanBase64 = '';
    if (hasPhoto) {
      if (!VALID_MIME_TYPES.has(mimeType)) {
        res.status(400).json({
          error: 'Please upload a valid JPEG, PNG, or WebP photo.',
        });
        return;
      }
      if (rawBase64.length > MAX_BASE64_LENGTH) {
        res.status(400).json({
          error: 'Photo is too large to analyze. Please use a smaller photo.',
        });
        return;
      }
      cleanBase64 = rawBase64.includes(',') ? rawBase64.split(',')[1] : rawBase64;
      if (!/^[A-Za-z0-9+/=\s]+$/.test(cleanBase64)) {
        res.status(400).json({ error: 'Invalid image encoding.' });
        return;
      }
      cleanBase64 = cleanBase64.replace(/\s+/g, '');
    }

    const optionsList = VALID_CATEGORIES.map(
      (cat) => `${cat}: [${CATEGORY_ISSUE_MAP[cat].join(' | ')}]`
    ).join('\n');

    const promptLines = [
      'Classify this civic infrastructure report from a city neighborhood (e.g., Bengaluru).',
      'The reporter text may be written in English, Hinglish (Hindi in Latin script), Hindi, Kannada, or mixed languages.',
      hasDescription ? `Reporter description: "${description}"` : 'No text description provided; classify from the photo only.',
      hasPhoto ? 'A photo of the issue is attached.' : 'No photo provided; classify from the description only.',
      '',
      'Pick the single best matching category and exact issueType from the allowlist below:',
      optionsList,
      '',
      'Severity rubric:',
      '- low: minor inconvenience, easy to work around',
      '- medium: noticeable disruption affecting a street or a few households',
      '- high: major outage or disruption affecting many residents or blocking access',
      '- critical: immediate safety hazard (live wire, severe flooding, open drain/manhole, collapsed road, contaminated drinking water)',
      '',
      'Return a clear, plain-English one-line summary (under 140 characters) translating/condensing the issue without inventing facts or numbers.',
      'Also provide a short 1-sentence reason explaining the chosen category and severity.',
    ];

    const inputBlocks: Array<
      | { type: 'image'; mime_type: string; data: string }
      | { type: 'text'; text: string }
    > = [];

    if (hasPhoto) {
      inputBlocks.push({
        type: 'image',
        mime_type: mimeType,
        data: cleanBase64,
      });
    }
    inputBlocks.push({
      type: 'text',
      text: promptLines.join('\n'),
    });

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction:
          'You classify multilingual civic infrastructure reports (including English, Hinglish, Hindi, and Kannada) and optional photos into exact allowed categories, issue types, severities, and a concise one-line English summary. Never invent facts, street names, or numbers not present in the input.',
        generation_config: {
          thinking_level: 'low',
        },
        input: inputBlocks,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              category: {
                type: 'string',
                enum: VALID_CATEGORIES,
              },
              issueType: {
                type: 'string',
              },
              severity: {
                type: 'string',
                enum: [...VALID_SEVERITIES],
              },
              summary: {
                type: 'string',
              },
              reason: {
                type: 'string',
              },
            },
            required: ['category', 'issueType', 'severity', 'summary', 'reason'],
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({
          error: 'Could not generate suggestions. Please fill the fields manually.',
        });
        return;
      }

      let parsed: {
        category?: string;
        issueType?: string;
        severity?: string;
        summary?: string;
        reason?: string;
      };
      try {
        parsed = JSON.parse(rawText);
      } catch {
        res.status(502).json({
          error: 'Unexpected suggestion format. Please select values manually.',
        });
        return;
      }

      const category =
        parsed.category && VALID_CATEGORIES.includes(parsed.category)
          ? parsed.category
          : 'public_services';
      const allowedIssues = CATEGORY_ISSUE_MAP[category];
      const issueType =
        allowedIssues.find(
          (t) => t.toLowerCase() === String(parsed.issueType ?? '').trim().toLowerCase()
        ) || allowedIssues[0];
      const severity =
        parsed.severity && (VALID_SEVERITIES as readonly string[]).includes(parsed.severity)
          ? parsed.severity
          : 'medium';
      const summary = clampString(parsed.summary, 180) || issueType;
      const reason = clampString(parsed.reason, 220);

      res.json({
        category,
        issueType,
        severity,
        summary,
        reason,
      });
    } catch (err) {
      handleGeminiError(
        res,
        err,
        'Smart report analysis failed. You can still pick the issue type and severity manually.'
      );
    }
  });

  /**
   * 2. Duplicate Check
   * Compares a new report (any language) against open reports within 200 m
   * and returns whether each candidate likely describes the same underlying problem.
   */
  app.post('/api/check-duplicates', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Duplicate check assistant is currently unavailable. Review nearby incidents manually.',
      });
      return;
    }

    const body = req.body as {
      description?: unknown;
      category?: unknown;
      issueType?: unknown;
      areaLabel?: unknown;
      candidates?: unknown;
    } | undefined;

    const description = clampString(body?.description, 600);
    const category = clampString(body?.category, 40);
    const issueType = clampString(body?.issueType, 80);
    const areaLabel = clampString(body?.areaLabel, 120);
    const rawCandidates = Array.isArray(body?.candidates) ? body!.candidates : [];

    if (rawCandidates.length === 0) {
      res.json({ matches: [] });
      return;
    }

    const candidates = rawCandidates.slice(0, 8).map((c) => {
      const obj = (c ?? {}) as Record<string, unknown>;
      return {
        id: clampString(obj.id, 128),
        category: clampString(obj.category, 40),
        issueType: clampString(obj.issueType, 80),
        description: clampString(obj.description, 300),
        areaLabel: clampString(obj.areaLabel, 120),
        distanceMeters: Math.round(clampNumber(obj.distanceMeters, 0, 500)),
        status: clampString(obj.status, 24),
        severity: clampString(obj.severity, 20),
      };
    }).filter((c) => c.id.length > 0);

    if (candidates.length === 0) {
      res.json({ matches: [] });
      return;
    }

    const prompt = [
      'Compare a new civic issue report against existing open reports within 200 meters.',
      'Understand descriptions written in any language, including Hinglish, Hindi, Kannada, and English.',
      'Mark isDuplicate=true only if both describe the SAME underlying physical problem or outage in the same stretch (even if phrased differently or in another language).',
      '',
      'New report:',
      JSON.stringify({ category, issueType, areaLabel, description }),
      '',
      'Existing open reports within 200 m:',
      JSON.stringify(candidates),
    ].join('\n');

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction:
          'You compare a new civic problem report against nearby open reports (within 200 m) to identify likely duplicates across languages (including Hinglish and Kannada). Return conservative, accurate matches with a short plain-English reason.',
        generation_config: {
          thinking_level: 'low',
        },
        input: prompt,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              matches: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'string' },
                    isDuplicate: { type: 'boolean' },
                    confidence: {
                      type: 'string',
                      enum: ['high', 'medium', 'low'],
                    },
                    reason: { type: 'string' },
                  },
                  required: ['id', 'isDuplicate', 'confidence', 'reason'],
                },
              },
            },
            required: ['matches'],
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({
          error: 'Could not run duplicate check. You can review the nearby list manually.',
        });
        return;
      }

      let parsed: { matches?: unknown[] };
      try {
        parsed = JSON.parse(rawText);
      } catch {
        res.status(502).json({
          error: 'Unexpected duplicate-check response. You can proceed normally.',
        });
        return;
      }

      const allowedIds = new Set(candidates.map((c) => c.id));
      const safeMatches = (Array.isArray(parsed.matches) ? parsed.matches : [])
        .map((m) => {
          const obj = (m ?? {}) as Record<string, unknown>;
          const id = clampString(obj.id, 128);
          const confidence =
            obj.confidence === 'high' || obj.confidence === 'medium' || obj.confidence === 'low'
              ? obj.confidence
              : 'low';
          return {
            id,
            isDuplicate: Boolean(obj.isDuplicate),
            confidence,
            reason: clampString(obj.reason, 180),
          };
        })
        .filter((m) => allowedIds.has(m.id));

      res.json({ matches: safeMatches });
    } catch (err) {
      handleGeminiError(
        res,
        err,
        'Duplicate check failed. Nearby reports are still shown for manual review.'
      );
    }
  });

  /**
   * 3. Area Briefing
   * Receives ONLY computed statistics for the top 5 zones and returns a concise
   * briefing, possible causes clearly marked as hypotheses, and suggested inspections.
   * Strictly prohibited from inventing numbers.
   */
  app.post('/api/area-briefing', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Area briefing is currently unavailable. Computed dashboard stats remain accurate.',
      });
      return;
    }

    const body = req.body as {
      zones?: unknown;
      radiusMeters?: unknown;
      windowDays?: unknown;
    } | undefined;

    const rawZones = Array.isArray(body?.zones) ? body!.zones : [];
    if (rawZones.length === 0) {
      res.status(400).json({
        error: 'No active zones available to brief.',
      });
      return;
    }

    const radiusMeters = Math.round(clampNumber(body?.radiusMeters, 50, 5000));
    const windowDays = Math.round(clampNumber(body?.windowDays, 1, 365));

    // Strip any unexpected fields so ONLY computed statistics reach Gemini
    const zones = rawZones.slice(0, 5).map((z) => {
      const obj = (z ?? {}) as Record<string, unknown>;
      const alerts = Array.isArray(obj.alerts)
        ? obj.alerts.map((a) => clampString(a, 24)).filter(Boolean).slice(0, 4)
        : [];
      return {
        areaLabel: clampString(obj.areaLabel, 120),
        category: clampString(obj.category, 40),
        issueType: clampString(obj.issueType, 80),
        priorityScore: Math.round(clampNumber(obj.priorityScore, 0, 100)),
        severity: clampString(obj.severity, 20),
        status: clampString(obj.status, 24),
        reportCount: Math.round(clampNumber(obj.reportCount, 0, 10000)),
        confirmations: Math.round(clampNumber(obj.confirmations, 0, 100000)),
        activeWeeksLast8: Math.round(clampNumber(obj.activeWeeksLast8, 0, 8)),
        last30dCount: Math.round(clampNumber(obj.last30dCount, 0, 10000)),
        prev30dCount: Math.round(clampNumber(obj.prev30dCount, 0, 10000)),
        trend: clampString(obj.trend, 20),
        alerts,
        avgDurationMins: Math.round(clampNumber(obj.avgDurationMins, 0, 10080)),
        peakWindowLabel: clampString(obj.peakWindowLabel, 40),
        daysUnresolved: Math.round(clampNumber(obj.daysUnresolved, 0, 365)),
      };
    });

    const prompt = [
      `Prepare a concise operational briefing for the top ${zones.length} civic failure zones.`,
      `Grouping window used: ${radiusMeters} m radius, ${windowDays} days.`,
      'STRICT RULE: Use ONLY the numbers, area names, and issue types supplied in the JSON below. NEVER invent counts, percentages, dates, rupee amounts, or extra locations.',
      'Label every possible cause explicitly as a hypothesis (not a proven fact).',
      '',
      'Computed statistics (top zones):',
      JSON.stringify(zones),
    ].join('\n');

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction:
          'You write concise civic operations briefings strictly from computed statistics. Never fabricate, extrapolate, or invent any number or percentage. Always frame possible causes as tentative hypotheses to verify via field inspection.',
        generation_config: {
          thinking_level: 'low',
        },
        input: prompt,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              summary: { type: 'string' },
              possibleCauses: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    areaLabel: { type: 'string' },
                    hypothesis: { type: 'string' },
                    basis: { type: 'string' },
                  },
                  required: ['areaLabel', 'hypothesis', 'basis'],
                },
              },
              suggestedInspections: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    areaLabel: { type: 'string' },
                    action: { type: 'string' },
                    priority: {
                      type: 'string',
                      enum: ['immediate', 'soon', 'routine'],
                    },
                  },
                  required: ['areaLabel', 'action', 'priority'],
                },
              },
            },
            required: ['summary', 'possibleCauses', 'suggestedInspections'],
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({
          error: 'Could not generate area briefing right now. Please try again.',
        });
        return;
      }

      let parsed: {
        summary?: unknown;
        possibleCauses?: unknown[];
        suggestedInspections?: unknown[];
      };
      try {
        parsed = JSON.parse(rawText);
      } catch {
        res.status(502).json({
          error: 'Unexpected briefing format received. Please try again.',
        });
        return;
      }

      const summary = clampString(parsed.summary, 600);
      const possibleCauses = (Array.isArray(parsed.possibleCauses) ? parsed.possibleCauses : [])
        .slice(0, 6)
        .map((item) => {
          const obj = (item ?? {}) as Record<string, unknown>;
          return {
            areaLabel: clampString(obj.areaLabel, 120),
            hypothesis: clampString(obj.hypothesis, 260),
            basis: clampString(obj.basis, 200),
          };
        })
        .filter((c) => c.hypothesis.length > 0);

      const suggestedInspections = (
        Array.isArray(parsed.suggestedInspections) ? parsed.suggestedInspections : []
      )
        .slice(0, 6)
        .map((item) => {
          const obj = (item ?? {}) as Record<string, unknown>;
          const priority =
            obj.priority === 'immediate' || obj.priority === 'soon' || obj.priority === 'routine'
              ? obj.priority
              : 'soon';
          return {
            areaLabel: clampString(obj.areaLabel, 120),
            action: clampString(obj.action, 260),
            priority,
          };
        })
        .filter((i) => i.action.length > 0);

      res.json({
        summary,
        possibleCauses,
        suggestedInspections,
      });
    } catch (err) {
      handleGeminiError(
        res,
        err,
        'Area briefing failed. Your computed zone statistics and alerts are unaffected.'
      );
    }
  });

  if (isProd) {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
    });
    // HMR is disabled in this environment, but Vite 8 still injects /@vite/client
    // with an active WebSocket client. Serve a minimal stub so dev CSS modules work
    // without attempting a failing WebSocket connection.
    const viteClientStub = `
const sheetsMap = new Map();
const linkSheetsMap = new Map();
let lastInsertedStyle;

if (typeof document !== 'undefined') {
  document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id]').forEach((el) => {
    const devId = el.getAttribute('data-vite-dev-id');
    if (devId) linkSheetsMap.set(devId, el);
  });
}

export function updateStyle(id, content) {
  if (typeof document === 'undefined' || linkSheetsMap.has(id)) return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    const nonce = document.querySelector('meta[property=csp-nonce]')?.nonce;
    if (nonce) style.setAttribute('nonce', nonce);
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
      setTimeout(() => {
        lastInsertedStyle = undefined;
      }, 0);
    } else {
      lastInsertedStyle.insertAdjacentElement('afterend', style);
    }
    lastInsertedStyle = style;
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}

export function removeStyle(id) {
  if (typeof document === 'undefined') return;
  if (linkSheetsMap.has(id)) {
    document
      .querySelectorAll(\`link[rel="stylesheet"][data-vite-dev-id="\${CSS.escape(id)}"]\`)
      .forEach((el) => el.remove());
    linkSheetsMap.delete(id);
  }
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}

export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}

export function injectQuery(url) {
  return url;
}

export class ErrorOverlay {}
`.trimStart();

    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.send(viteClientStub);
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`GullyReport server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
