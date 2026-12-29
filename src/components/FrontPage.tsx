import { useState } from 'react';
import {
  ArrowRight,
  Check,
  Droplet,
  MapPin,
  Megaphone,
  Menu,
  Pencil,
  Trash2,
  Waves,
  X,
} from 'lucide-react';
import heroStreetRight from '../assets/images/hero_street_right.jpg';
import issueGarbage from '../assets/images/issue_garbage.jpg';
import issueRoad from '../assets/images/issue_road.jpg';
import issueWater from '../assets/images/issue_water.jpg';
import issueDrainage from '../assets/images/issue_drainage.jpg';
import aboutSkyline from '../assets/images/about_skyline_clean.png';
import type { ServiceCategory } from '../types';

interface FrontPageProps {
  onReportProblem: (category?: ServiceCategory) => void;
  onExploreMap: (category?: ServiceCategory | 'all') => void;
  onOpenDashboard: () => void;
}

function RoadIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path d="M9.2 3L4 21h6.8l.4-4h1.6l.4 4H20L14.8 3h-2.1l.3 4h-2l.3-4H9.2zm2 6.5h1.6l.3 4h-2.2l.3-4z" />
    </svg>
  );
}

function BrandPin({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 28 32" fill="currentColor" className={className} aria-hidden="true">
      <path d="M14 0C6.27 0 0 6.27 0 14c0 9.6 12.2 17.2 13.06 17.73a1.8 1.8 0 0 0 1.88 0C15.8 31.2 28 23.6 28 14 28 6.27 21.73 0 14 0zm0 19a5 5 0 1 1 0-10 5 5 0 0 1 0 10z" />
    </svg>
  );
}

const FEATURED_CARDS: Array<{
  id: string;
  title: string;
  location: string;
  timeLabel: string;
  pillClass: string;
  image: string;
  category: ServiceCategory;
  icon: 'trash' | 'road' | 'water' | 'drain';
}> = [
  {
    id: 'garbage',
    title: 'Garbage Problem',
    location: 'Near Main Road',
    timeLabel: '2h ago',
    pillClass: 'bg-[#FBE0E4] text-[#9E2A3B]',
    image: issueGarbage,
    category: 'public_services',
    icon: 'trash',
  },
  {
    id: 'road',
    title: 'Road Damage',
    location: 'Near Bus Stop',
    timeLabel: '3h ago',
    pillClass: 'bg-[#FCE5D4] text-[#A24916]',
    image: issueRoad,
    category: 'public_services',
    icon: 'road',
  },
  {
    id: 'water',
    title: 'Water Shortage',
    location: 'In Gandhi Nagar',
    timeLabel: '4h ago',
    pillClass: 'bg-[#D7F2DF] text-[#176438]',
    image: issueWater,
    category: 'water',
    icon: 'water',
  },
  {
    id: 'drainage',
    title: 'Drainage Issue',
    location: 'Near Market',
    timeLabel: '5h ago',
    pillClass: 'bg-[#E9E0FC] text-[#5B31B6]',
    image: issueDrainage,
    category: 'public_services',
    icon: 'drain',
  },
];

function IssueCardIcon({ icon }: { icon: 'trash' | 'road' | 'water' | 'drain' }) {
  if (icon === 'trash') return <Trash2 className="w-5 h-5 text-[#0C2620] shrink-0" strokeWidth={2.1} />;
  if (icon === 'road') return <RoadIcon className="w-5 h-5 text-[#0C2620] shrink-0" />;
  if (icon === 'water') return <Droplet className="w-5 h-5 text-[#1E88E5] fill-[#1E88E5] shrink-0" />;
  return <Waves className="w-5 h-5 text-[#0C2620] shrink-0" strokeWidth={2.2} />;
}

export function FrontPage({
  onReportProblem,
  onExploreMap,
  onOpenDashboard,
}: FrontPageProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [knowMoreOpen, setKnowMoreOpen] = useState(false);

  const scrollToTop = () => {
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const scrollToAbout = () => {
    setMobileMenuOpen(false);
    document.getElementById('about-gully-report')?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen flex flex-col bg-white text-[#0B1F1B]">
      {/* 1. NAVIGATION BAR */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-[#EBF0EC]">
        <div className="max-w-[1160px] mx-auto px-5 sm:px-8 h-[68px] flex items-center justify-between gap-4">
          {/* Logo */}
          <button
            type="button"
            onClick={scrollToTop}
            className="inline-flex items-center gap-2.5 text-[20px] font-bold tracking-tight text-[#0B1F1B] cursor-pointer whitespace-nowrap shrink-0"
          >
            <BrandPin className="w-6 h-7 text-[#0D7A48]" />
            <span>Gully Report</span>
          </button>

          {/* Center Nav */}
          <nav aria-label="Main navigation" className="hidden md:flex items-center gap-10">
            <button
              type="button"
              onClick={scrollToTop}
              className="h-[68px] px-1 text-[15px] font-semibold text-[#0E7B47] border-b-[2.5px] border-[#0E7B47] cursor-pointer whitespace-nowrap"
            >
              Home
            </button>
            <button
              type="button"
              onClick={() => onExploreMap('all')}
              className="h-[68px] px-1 text-[15px] font-semibold text-[#0F2622] hover:text-[#0E7B47] transition-colors border-b-[2.5px] border-transparent cursor-pointer whitespace-nowrap"
            >
              Explore
            </button>
            <button
              type="button"
              onClick={scrollToAbout}
              className="h-[68px] px-1 text-[15px] font-semibold text-[#0F2622] hover:text-[#0E7B47] transition-colors border-b-[2.5px] border-transparent cursor-pointer whitespace-nowrap"
            >
              About
            </button>
          </nav>

          {/* Right CTA */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onReportProblem()}
              className="h-[42px] px-5 rounded-full bg-[#06402B] hover:bg-[#053322] text-white text-[14px] font-semibold inline-flex items-center gap-2 shadow-sm transition-colors cursor-pointer whitespace-nowrap"
            >
              <span className="hidden sm:inline">Report a Problem</span>
              <span className="sm:hidden">Report</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
              className="md:hidden h-10 w-10 rounded-full border border-[#DCE6DF] text-[#0B1F1B] inline-flex items-center justify-center cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Mobile menu */}
        {mobileMenuOpen && (
          <div className="md:hidden bg-white border-t border-[#EBF0EC] px-5 py-3 flex flex-col gap-1">
            <button
              type="button"
              onClick={scrollToTop}
              className="min-h-[44px] px-3 rounded-xl text-left text-sm font-semibold text-[#0E7B47] bg-[#EAF5ED] cursor-pointer"
            >
              Home
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onExploreMap('all');
              }}
              className="min-h-[44px] px-3 rounded-xl text-left text-sm font-semibold text-[#0B1F1B] cursor-pointer"
            >
              Explore
            </button>
            <button
              type="button"
              onClick={scrollToAbout}
              className="min-h-[44px] px-3 rounded-xl text-left text-sm font-semibold text-[#0B1F1B] cursor-pointer"
            >
              About
            </button>
          </div>
        )}
      </header>

      <main className="flex-1">
        {/* 2. HERO SECTION */}
        <section className="relative overflow-hidden bg-[#E6EFF5] border-b border-[#E5ECE8]">
          {/* Right-side exact street + tilted map artwork from mockup */}
          <div className="relative max-w-[1280px] mx-auto min-h-[410px] sm:min-h-[440px] lg:min-h-[460px] flex flex-col lg:flex-row lg:items-center">
            {/* Desktop Background Image stretched cleanly on the right */}
            <div
              className="hidden lg:block absolute inset-y-0 right-0 w-[68%] pointer-events-none"
              aria-hidden="true"
            >
              <img
                src={heroStreetRight}
                alt=""
                className="w-full h-full object-cover object-right"
              />
              {/* Smooth left fade matching the photo's soft sky transition */}
              <div
                className="absolute inset-0"
                style={{
                  background:
                    'linear-gradient(90deg, #E6EFF5 0%, rgba(230,239,245,0.92) 10%, rgba(230,239,245,0.28) 28%, rgba(230,239,245,0) 48%)',
                }}
              />
            </div>

            {/* Subtle left tint gradient so text stays ultra-crisp */}
            <div
              className="hidden lg:block absolute inset-y-0 left-0 w-[44%] pointer-events-none"
              style={{
                background:
                  'linear-gradient(90deg, #E6EFF5 65%, rgba(230,239,245,0) 100%)',
              }}
              aria-hidden="true"
            />

            {/* Clickable hotspot over the tilted map card on desktop */}
            <button
              type="button"
              onClick={() => onExploreMap('all')}
              aria-label="Open live map to explore Garbage Accumulation near Park Road"
              className="hidden lg:block absolute right-[2%] top-[10%] w-[38%] h-[78%] z-10 cursor-pointer rounded-3xl"
            />

            {/* Hero Left Copy */}
            <div className="relative z-10 w-full lg:w-[49%] px-5 sm:px-8 lg:pl-14 lg:pr-6 pt-12 pb-8 lg:py-16">
              <h1 className="text-[36px] sm:text-[46px] lg:text-[52px] font-extrabold leading-[1.08] tracking-[-0.03em] text-[#0B1F1B]">
                Something Wrong
                <br />
                in Your Gully?
                <br />
                <span className="text-[#0E7B47]">Let&apos;s Report It.</span>
              </h1>

              <p className="mt-4 text-[16px] sm:text-[18px] leading-[1.5] text-[#2F4540] max-w-[400px]">
                Find, report and track local issues like water, garbage, roads and more.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3.5">
                <button
                  type="button"
                  onClick={() => onReportProblem()}
                  className="h-[48px] px-6 rounded-full bg-[#06402B] hover:bg-[#053322] text-white text-[15px] font-semibold inline-flex items-center gap-2.5 shadow-md transition-colors cursor-pointer"
                >
                  <Megaphone className="w-4 h-4" />
                  <span>Report a Problem</span>
                </button>

                <button
                  type="button"
                  onClick={() => onExploreMap('all')}
                  className="h-[48px] px-6 rounded-full bg-white/85 hover:bg-white border-[1.5px] border-[#137A48] text-[#06402B] text-[15px] font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <MapPin className="w-4 h-4 text-[#0E7B47]" />
                  <span>Explore Map</span>
                </button>
              </div>
            </div>

            {/* Mobile / Tablet Image below text */}
            <button
              type="button"
              onClick={() => onExploreMap('all')}
              className="lg:hidden relative w-full h-[250px] sm:h-[320px] overflow-hidden cursor-pointer block"
              aria-label="Explore local issues on the live map"
            >
              <img
                src={heroStreetRight}
                alt="Local neighbourhood street with interactive map preview showing nearby reports"
                className="w-full h-full object-cover object-right"
              />
              <div
                className="absolute inset-x-0 top-0 h-10 pointer-events-none"
                style={{
                  background: 'linear-gradient(180deg, #E6EFF5 0%, rgba(230,239,245,0) 100%)',
                }}
              />
            </button>
          </div>
        </section>

        {/* 3. WHAT'S HAPPENING AROUND YOU? */}
        <section className="max-w-[1160px] mx-auto px-5 sm:px-8 pt-10 pb-8">
          <div className="flex items-center justify-center gap-4 mb-7">
            <span className="h-[1.5px] w-10 sm:w-16 bg-[#7AB893]" aria-hidden="true" />
            <h2 className="text-[22px] sm:text-[26px] font-bold tracking-tight text-[#0B1F1B] text-center">
              What&apos;s Happening Around You?
            </h2>
            <span className="h-[1.5px] w-10 sm:w-16 bg-[#7AB893]" aria-hidden="true" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {FEATURED_CARDS.map((card) => (
              <button
                key={card.id}
                type="button"
                onClick={() => onExploreMap(card.category)}
                className="group bg-white rounded-2xl border border-[#E6EDE8] shadow-[0_6px_20px_-10px_rgba(11,31,27,0.16)] hover:shadow-[0_12px_28px_-10px_rgba(6,64,43,0.22)] hover:-translate-y-0.5 transition-all overflow-hidden text-left cursor-pointer"
              >
                <div className="h-[126px] w-full overflow-hidden bg-[#EEF3F0]">
                  <img
                    src={card.image}
                    alt={card.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                </div>

                <div className="px-3.5 py-3 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <IssueCardIcon icon={card.icon} />
                    <div className="min-w-0">
                      <div className="text-[14px] font-bold text-[#0B1F1B] leading-tight truncate">
                        {card.title}
                      </div>
                      <div className="text-[12px] text-[#4F635E] leading-tight mt-0.5 truncate">
                        {card.location}
                      </div>
                    </div>
                  </div>

                  <span
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0 ${card.pillClass}`}
                  >
                    {card.timeLabel}
                  </span>
                </div>
              </button>
            ))}
          </div>
        </section>

        {/* 4. HOW IT WORKS? */}
        <section className="max-w-[1160px] mx-auto px-5 sm:px-8 pt-6 pb-9">
          <div className="flex items-center justify-center gap-4 mb-8">
            <span className="h-[1.5px] w-10 sm:w-16 bg-[#7AB893]" aria-hidden="true" />
            <h2 className="text-[22px] sm:text-[26px] font-bold tracking-tight text-[#0B1F1B] text-center">
              How It Works?
            </h2>
            <span className="h-[1.5px] w-10 sm:w-16 bg-[#7AB893]" aria-hidden="true" />
          </div>

          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-6 md:gap-4 max-w-[1000px] mx-auto">
            {/* Step 1 */}
            <button
              type="button"
              onClick={() => onReportProblem()}
              className="flex items-center gap-4 text-left flex-1 group cursor-pointer"
            >
              <span className="w-[62px] h-[62px] rounded-full bg-[#E6F4EA] group-hover:bg-[#D5ECDC] transition-colors flex items-center justify-center shrink-0">
                <Pencil className="w-6 h-6 text-[#06402B] -rotate-6" strokeWidth={2.2} />
              </span>
              <div>
                <h3 className="text-[16px] font-bold text-[#0B1F1B]">1. Report an Issue</h3>
                <p className="text-[13.5px] text-[#435954] leading-snug mt-0.5 max-w-[180px]">
                  Share the problem in your area.
                </p>
              </div>
            </button>

            <ArrowRight className="hidden md:block w-6 h-6 text-[#A3B4AD] shrink-0" strokeWidth={1.6} />

            {/* Step 2 */}
            <button
              type="button"
              onClick={() => onExploreMap('all')}
              className="flex items-center gap-4 text-left flex-1 group cursor-pointer"
            >
              <span className="w-[62px] h-[62px] rounded-full bg-[#E6F4EA] group-hover:bg-[#D5ECDC] transition-colors flex items-center justify-center shrink-0">
                <BrandPin className="w-6 h-7 text-[#06402B]" />
              </span>
              <div>
                <h3 className="text-[16px] font-bold text-[#0B1F1B]">2. See on Map</h3>
                <p className="text-[13.5px] text-[#435954] leading-snug mt-0.5 max-w-[180px]">
                  Find similar issues nearby.
                </p>
              </div>
            </button>

            <ArrowRight className="hidden md:block w-6 h-6 text-[#A3B4AD] shrink-0" strokeWidth={1.6} />

            {/* Step 3 */}
            <button
              type="button"
              onClick={onOpenDashboard}
              className="flex items-center gap-4 text-left flex-1 group cursor-pointer"
            >
              <span className="w-[62px] h-[62px] rounded-full bg-[#E6F4EA] group-hover:bg-[#D5ECDC] transition-colors flex items-center justify-center shrink-0">
                <span className="w-8 h-8 rounded-full bg-[#06402B] flex items-center justify-center">
                  <Check className="w-4 h-4 text-white" strokeWidth={3} />
                </span>
              </span>
              <div>
                <h3 className="text-[16px] font-bold text-[#0B1F1B]">3. Help Your Community</h3>
                <p className="text-[13.5px] text-[#435954] leading-snug mt-0.5 max-w-[200px]">
                  Together, let&apos;s build a better neighbourhood.
                </p>
              </div>
            </button>
          </div>
        </section>

        {/* 5. ABOUT GULLY REPORT BANNER */}
        <section
          id="about-gully-report"
          className="scroll-mt-20 max-w-[1160px] mx-auto px-5 sm:px-8 pb-8"
        >
          <div className="relative rounded-2xl bg-[#E1F1E6] overflow-hidden px-6 sm:px-8 py-6 sm:py-7 min-h-[142px] flex flex-col md:flex-row md:items-center gap-5 md:gap-8">
            <div className="relative z-10 max-w-[360px]">
              <h2 className="text-[20px] sm:text-[22px] font-bold text-[#0B1F1B]">
                About Gully Report
              </h2>
              <p className="mt-2 text-[14px] leading-relaxed text-[#2C4740]">
                A community-driven platform to make local problems visible. Because a better city
                starts with an aware community.
              </p>
            </div>

            <div className="relative z-10 md:ml-4 self-start md:self-center">
              <button
                type="button"
                onClick={() => setKnowMoreOpen((v) => !v)}
                className="h-[42px] px-6 rounded-full bg-[#06402B] hover:bg-[#053322] text-white text-[14px] font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>{knowMoreOpen ? 'Hide Details' : 'Know More'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            {/* Right-aligned exact green Indian skyline silhouette */}
            <img
              src={aboutSkyline}
              alt=""
              aria-hidden="true"
              className="hidden md:block absolute right-0 bottom-0 h-[126px] w-auto object-contain object-right-bottom opacity-95 pointer-events-none select-none"
            />
          </div>

          {knowMoreOpen && (
            <div className="mt-3 rounded-2xl border border-[#D4E7DA] bg-[#F5FBF6] px-6 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <p className="text-sm text-[#2C4740] leading-relaxed max-w-2xl">
                Every report submitted on Gully Report is pinned on the live neighbourhood map.
                Similar complaints nearby are grouped automatically so recurring water, power,
                internet, road, and waste issues stand out clearly on the Dashboard and Department
                views.
              </p>
              <button
                type="button"
                onClick={onOpenDashboard}
                className="h-10 px-4 rounded-full bg-white border border-[#137A48] text-[#06402B] text-xs font-semibold whitespace-nowrap self-start sm:self-center cursor-pointer hover:bg-[#EAF5ED]"
              >
                View Dashboard
              </button>
            </div>
          )}
        </section>
      </main>

      {/* 6. DARK FOREST-GREEN FOOTER */}
      <footer className="bg-[#063B27] text-white">
        <div className="max-w-[1160px] mx-auto px-5 sm:px-8 h-auto sm:h-[60px] py-4 sm:py-0 flex flex-col sm:flex-row items-center justify-between gap-4">
          {/* Left Logo */}
          <button
            type="button"
            onClick={scrollToTop}
            className="inline-flex items-center gap-2 text-[15px] font-bold text-white cursor-pointer"
          >
            <BrandPin className="w-4 h-5 text-white" />
            <span>Gully Report</span>
          </button>

          {/* Center Links */}
          <nav aria-label="Footer navigation" className="flex items-center gap-8 text-[13.5px] font-medium text-white/90">
            <button type="button" onClick={scrollToTop} className="hover:text-white cursor-pointer">
              Home
            </button>
            <button
              type="button"
              onClick={() => onExploreMap('all')}
              className="hover:text-white cursor-pointer"
            >
              Explore
            </button>
            <button type="button" onClick={scrollToAbout} className="hover:text-white cursor-pointer">
              About
            </button>
          </nav>

          {/* Right Social Icons matching mockup */}
          <div className="flex items-center gap-4 text-white/85">
            <a
              href="#github"
              onClick={(e) => {
                e.preventDefault();
                onOpenDashboard();
              }}
              aria-label="Gully Report Dashboard"
              className="hover:text-white transition-colors"
            >
              <svg viewBox="0 0 24 24" fill="currentColor" className="w-[18px] h-[18px]" aria-hidden="true">
                <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.55v-1.95c-3.2.69-3.87-1.54-3.87-1.54-.52-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.76 2.7 1.25 3.36.96.1-.75.4-1.25.73-1.54-2.55-.29-5.24-1.28-5.24-5.68 0-1.25.45-2.28 1.18-3.08-.12-.29-.51-1.46.11-3.04 0 0 .97-.31 3.16 1.18a10.9 10.9 0 0 1 5.76 0c2.19-1.49 3.16-1.18 3.16-1.18.62 1.58.23 2.75.11 3.04.74.8 1.18 1.83 1.18 3.08 0 4.41-2.69 5.39-5.25 5.67.41.36.78 1.06.78 2.13v3.16c0 .31.21.67.8.55A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5z" />
              </svg>
            </a>
            <a
              href="#instagram"
              onClick={(e) => {
                e.preventDefault();
                onExploreMap('all');
              }}
              aria-label="Explore local reports"
              className="hover:text-white transition-colors"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-[18px] h-[18px]" aria-hidden="true">
                <rect x="3" y="3" width="18" height="18" rx="5" />
                <circle cx="12" cy="12" r="4" />
                <circle cx="17.5" cy="6.5" r="0.8" fill="currentColor" stroke="none" />
              </svg>
            </a>
            <a
              href="#x"
              onClick={(e) => {
                e.preventDefault();
                onExploreMap('all');
              }}
              aria-label="Gully Report updates"
              className="hover:text-white transition-colors"
            >
              <svg viewBox="0 0 24 24" fill="currentColor" className="w-[16px] h-[16px]" aria-hidden="true">
                <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
              </svg>
            </a>
            <a
              href="#youtube"
              onClick={(e) => {
                e.preventDefault();
                onReportProblem();
              }}
              aria-label="Report a problem"
              className="hover:text-white transition-colors"
            >
              <svg viewBox="0 0 24 24" fill="currentColor" className="w-[19px] h-[19px]" aria-hidden="true">
                <path d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.6 12 3.6 12 3.6s-7.5 0-9.4.5A3 3 0 0 0 .5 6.2 31.3 31.3 0 0 0 0 12a31.3 31.3 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.5 9.4.5 9.4.5s7.5 0 9.4-.5a3 3 0 0 0 2.1-2.1A31.3 31.3 0 0 0 24 12a31.3 31.3 0 0 0-.5-5.8zM9.6 15.6V8.4l6.3 3.6-6.3 3.6z" />
              </svg>
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
