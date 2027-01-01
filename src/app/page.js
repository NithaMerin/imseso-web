"use client";
import React, { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import FooterTab from "./components/FooterTab";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { DEFAULT_BANNERS_DATA } from "@/lib/defaultBannersData";
import "./text.css";

const SLIDE_DURATION_MS = 5500;
const isExternalLink = (url) => /^https?:\/\//i.test(url || "");

const HomePage = () => {
  const [heroSlides, setHeroSlides] = useState(DEFAULT_BANNERS_DATA);
  const [currentSlide, setCurrentSlide] = useState(0);

  // Fetch active banners from Supabase (falls back to default bundled slides gracefully)
  useEffect(() => {
    const fetchActiveBanners = async () => {
      try {
        const { data, error } = await supabase
          .from("banners")
          .select("*")
          .eq("is_active", true)
          .order("display_order", { ascending: true })
          .order("created_at", { ascending: true });

        if (!error && data && data.length > 0) {
          setHeroSlides(data);
          setCurrentSlide(0);
        }
      } catch (err) {
        console.warn("Using default homepage banners:", err?.message || err);
      }
    };

    fetchActiveBanners();
  }, []);

  // Continuously auto-advance banner slides with no manual buttons needed
  useEffect(() => {
    if (heroSlides.length <= 1) return;
    const timer = setInterval(() => {
      setCurrentSlide((prev) => (prev + 1) % heroSlides.length);
    }, SLIDE_DURATION_MS);
    return () => clearInterval(timer);
  }, [heroSlides.length]);

  const activeSlide = heroSlides[currentSlide] || heroSlides[0];
  const activeKey = activeSlide?.id || `slide-${currentSlide}`;
  const btnText = activeSlide?.button_text?.trim();
  const btnLink = activeSlide?.button_link?.trim() || "/donate";

  // Alternate subtle Ken Burns pan direction for natural cinematic variety
  const panFromX = currentSlide % 2 === 0 ? "1.5%" : "-1.5%";

  return (
    <div className="relative bg-slate-900 transition-colors duration-300">
      {/* Automatic Animated Hero Banner */}
      <div className="relative w-full h-[500px] sm:h-[550px] md:h-[620px] overflow-hidden mb-12 bg-slate-950 select-none">
        <AnimatePresence mode="sync">
          {activeSlide && (
            <motion.div
              key={activeKey}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 1.15, ease: [0.4, 0, 0.2, 1] }}
              className="absolute inset-0"
            >
              {/* Background Image with Cinematic Ken Burns Zoom & Drift */}
              <motion.img
                src={activeSlide.image_url || "/imseso.jpeg"}
                alt={activeSlide.title || "IMSESO Banner"}
                initial={{ scale: 1.09, x: panFromX }}
                animate={{ scale: 1, x: "0%" }}
                exit={{ scale: 1.04 }}
                transition={{
                  scale: { duration: SLIDE_DURATION_MS / 1000 + 1.2, ease: "easeOut" },
                  x: { duration: SLIDE_DURATION_MS / 1000 + 1.2, ease: "easeOut" }
                }}
                className="w-full h-full object-cover will-change-transform"
                onError={(e) => {
                  e.currentTarget.src = "/imseso.jpeg";
                }}
              />

              {/* Gradient overlays for crisp text contrast */}
              <div className="absolute inset-0 bg-gradient-to-l from-slate-950/85 via-slate-950/50 to-slate-950/20"></div>
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-transparent to-slate-950/25"></div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Staggered Animated Text Overlay */}
        <div className="absolute inset-0 flex flex-col justify-center items-end text-right px-6 sm:px-12 md:px-20 pb-20 md:pb-24 z-10 pointer-events-none">
          <AnimatePresence mode="wait">
            {activeSlide && (
              <motion.div
                key={`content-${activeKey}`}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0, x: -24 }}
                transition={{ duration: 0.45, ease: "easeInOut" }}
                className="max-w-2xl pointer-events-auto"
              >
                {activeSlide.badge_text && (
                  <motion.span
                    initial={{ opacity: 0, y: -12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.5, delay: 0.12, ease: "easeOut" }}
                    className="inline-block bg-sky-500/20 backdrop-blur-md border border-sky-400/40 text-sky-200 text-[11px] sm:text-xs font-bold uppercase tracking-widest px-3.5 py-1 rounded-full mb-3 shadow-lg"
                  >
                    {activeSlide.badge_text}
                  </motion.span>
                )}

                <motion.h1
                  initial={{ opacity: 0, x: 32 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.65, delay: 0.22, ease: [0.22, 1, 0.36, 1] }}
                  className="text-3xl sm:text-4xl md:text-6xl font-black text-white head-oswald mb-2 md:mb-4 drop-shadow-xl leading-tight"
                >
                  {activeSlide.title}
                </motion.h1>

                {activeSlide.subtitle && (
                  <motion.p
                    initial={{ opacity: 0, x: 24 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.65, delay: 0.34, ease: [0.22, 1, 0.36, 1] }}
                    className="text-base sm:text-lg md:text-2xl text-sky-300 font-bold max-w-xl ml-auto drop-shadow-md leading-snug"
                  >
                    {activeSlide.subtitle}
                  </motion.p>
                )}

                {btnText && (
                  <motion.div
                    initial={{ opacity: 0, y: 14, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{ duration: 0.55, delay: 0.46, ease: "easeOut" }}
                  >
                    {isExternalLink(btnLink) ? (
                      <a
                        href={btnLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center space-x-2 bg-sky-500 hover:bg-sky-400 text-white px-6 py-2.5 md:px-8 md:py-3.5 mt-5 md:mt-8 rounded-full font-bold text-sm md:text-base transition duration-300 hover:scale-105 shadow-lg shadow-sky-500/30"
                      >
                        <span>{btnText}</span>
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 8l4 4m0 0l-4 4m4-4H3" />
                        </svg>
                      </a>
                    ) : (
                      <Link
                        href={btnLink}
                        className="inline-flex items-center space-x-2 bg-sky-500 hover:bg-sky-400 text-white px-6 py-2.5 md:px-8 md:py-3.5 mt-5 md:mt-8 rounded-full font-bold text-sm md:text-base transition duration-300 hover:scale-105 shadow-lg shadow-sky-500/30"
                      >
                        <span>{btnText}</span>
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 8l4 4m0 0l-4 4m4-4H3" />
                        </svg>
                      </Link>
                    )}
                  </motion.div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Floating Glass Navigation with Integrated Auto-Progress Bar */}
        <div className="absolute bottom-0 w-full z-20 backdrop-blur-md bg-black/35 border-t border-white/15">
          {heroSlides.length > 1 && (
            <div className="w-full flex items-center gap-1 px-0 pointer-events-none">
              {heroSlides.map((slide, idx) => {
                const isActive = idx === currentSlide;
                const isPast = idx < currentSlide;
                return (
                  <div
                    key={slide.id || idx}
                    className="h-[3px] flex-1 bg-white/15 overflow-hidden"
                  >
                    {isActive ? (
                      <motion.div
                        key={`progress-${activeKey}`}
                        initial={{ width: "0%" }}
                        animate={{ width: "100%" }}
                        transition={{ duration: SLIDE_DURATION_MS / 1000, ease: "linear" }}
                        className="h-full bg-gradient-to-r from-sky-400 via-cyan-300 to-blue-400 shadow-[0_0_8px_rgba(56,189,248,0.85)]"
                      />
                    ) : (
                      <div
                        className={`h-full transition-all duration-500 ${isPast ? "w-full bg-sky-400/50" : "w-0"
                          }`}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          )}
          <div className="py-4 md:py-6">
            <div className="container mx-auto flex flex-wrap justify-center gap-4 md:gap-12 px-4">
              {[
                { name: "ABOUT IMSESO", link: "/about" },
                { name: "OUR IMPACT", link: "/program" },
                { name: "DONATE", link: "/donate" },
                { name: "CONTACT US", link: "/contact" },
                { name: "EVENTS & NEWS", link: "/events-news" },
              ].map((item, idx) => (
                <Link key={idx} href={item.link} className="group">
                  <span className="text-white font-bold text-sm md:text-lg tracking-wider head-oswald relative overflow-hidden inline-block hover:text-sky-300 transition-colors duration-300">
                    {item.name}
                    <span className="block h-0.5 bg-sky-300 w-full transform scale-x-0 group-hover:scale-x-100 transition-transform duration-300"></span>
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="container flex flex-col items-center gap-4 m-4">

        {/* New Section: Sri Lanka Flood Relief */}
        <div className="w-full max-w-6xl mt-8 px-4 md:px-0 mx-auto">
          <div className="text-center">
            <h2 className="text-2xl md:text-5xl font-extrabold text-sky-400 head-oswald mb-2">
              MANDATE & STRATEGIC FOCUS
            </h2>
            <h3 className="text-lg md:text-2xl font-semibold text-sky-200 head-oswald mb-6">
              Child &amp; Youth Empowerment in Sri Lanka
            </h3>

            <h4 className="text-xl md:text-2xl font-bold text-slate-300 head-oswald mb-6 italic">
              ORGANIZATIONAL MANDATE
            </h4>
          </div>

          <div className="mx-auto max-w-4xl text-slate-300 head-oswald leading-relaxed space-y-6 text-justify">
            <p>
              IMSESO is committed to the holistic development, protection, and empowerment of children and youth in Sri
              Lanka, particularly in vulnerable, post-conflict, economically marginalized, disaster-affected, urban, rural, and
              estate communities.
            </p>

            <p>
              IMSESO works in alignment with national institutions including the Ministry of Education, Ministry of Health,
              National Child Protection Authority, Ministry of Women, Child Affairs and Social Empowerment, and National
              Youth Services Council.
            </p>

            <div>
              <strong className="block mb-2 text-white">CORE MANDATE AREAS</strong>
              <ul className="list-disc ml-6 md:ml-8 space-y-2">
                <li>Child rights protection and safeguarding</li>
                <li>Mental health and psychosocial wellbeing and nonviolent communication promotion</li>
                <li>Water, Sanitation &amp; Hygiene (WASH) in schools and communities</li>
                <li>Youth empowerment and leadership development</li>
                <li>Suicide prevention and substance abuse interventions</li>
                <li>Eco-leadership development for children and youth</li>
              </ul>
            </div>

            <div>
              <strong className="block mb-3 text-white">STRATEGIC OBJECTIVES</strong>

              <div className="space-y-6">
                <div>
                  <h5 className="font-semibold">1. Child Protection &amp; Safe Environments</h5>
                  <ul className="list-disc ml-6 md:ml-8 space-y-1">
                    <li>Strengthen community-based child protection systems</li>
                    <li>Prevent abuse, neglect, exploitation, and early marriage</li>
                    <li>Promote child-friendly schools, safe families and nurturing community spaces</li>
                  </ul>
                </div>

                <div>
                  <h5 className="font-semibold">2. Education &amp; Skills Development</h5>
                  <ul className="list-disc ml-6 md:ml-8 space-y-1">
                    <li>Support school retention and reintegration</li>
                    <li>Promote practical life skills and transformative value education</li>
                    <li>Provide market-aligned vocational training and apprenticeship pathways</li>
                  </ul>
                </div>

                <div>
                  <h5 className="font-semibold">3. Youth Leadership &amp; Civic Engagement</h5>
                  <ul className="list-disc ml-6 md:ml-8 space-y-1">
                    <li>Empower young people to take ownership of initiatives and strengthen community development through innovation and sustained engagement</li>
                    <li>Promote volunteerism and community service</li>
                    <li>Encourage youth participation in local governance</li>
                  </ul>
                </div>

                <div>
                  <h5 className="font-semibold">4. Inclusion &amp; Equity</h5>
                  <ul className="list-disc ml-6 md:ml-8 space-y-1">
                    <li>Promote gender equality and inclusive leadership</li>
                    <li>Ensure disability inclusion and meaningful participation</li>
                    <li>Engage marginalized socioeconomic, religious, linguistic, and cultural communities and amplify their voice</li>
                  </ul>
                </div>
              </div>
            </div>
          </div>
          {/* <div className="flex justify-start items-center gap-4 mt-6 max-w-4xl mx-auto">
            <a
              href="https://docs.google.com/forms/d/e/1FAIpQLSdQi3NIt-358qfuCy_PT6TK1fUEHv4EXzGs3Vudjm-ezSEtVg/viewform"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-block bg-blue-500 text-white px-6 py-3 rounded-full font-bold transition delay-150 duration-300 ease-in-out hover:-translate-y-1 hover:scale-110 hover:bg-sky-600 head-oswald"
            >
              Register Here
            </a>
            <a
              href="https://nvcfundacjazyrafy.pl/en/wydarzenie/holding-each-other-through-hard-times-sri-lanka-flood-relief/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-block bg-gray-600 text-white px-6 py-3 rounded-full font-bold transition delay-150 duration-300 ease-in-out hover:-translate-y-1 hover:scale-110 hover:bg-gray-700 head-oswald"
            >
              More Info
            </a>
          </div> */}

          {/* Video Section */}
          <div className="mt-8 flex justify-center">
            <div className="w-full max-w-4xl">
              <div className="aspect-video bg-gray-200 rounded-lg shadow-lg overflow-hidden relative group cursor-pointer">
                <video
                  className="w-full h-full object-cover"
                  controls
                  preload="metadata"
                  autoPlay={false}
                  muted={false}
                  playsInline
                  id="flood-relief-video"
                  onLoadedData={() => {
                    // Video is ready, ensure overlay is visible initially
                    const overlay = document.querySelector('.video-overlay');
                    if (overlay) overlay.style.display = 'flex';
                  }}
                  onPlay={() => {
                    const overlay = document.querySelector('.video-overlay');
                    const posterOverlay = document.querySelector('.poster-overlay');
                    if (overlay) overlay.style.display = 'none';
                    if (posterOverlay) posterOverlay.style.display = 'none';
                  }}
                  onPause={() => {
                    const overlay = document.querySelector('.video-overlay');
                    if (overlay) overlay.style.display = 'flex';
                  }}
                  onEnded={() => {
                    const overlay = document.querySelector('.video-overlay');
                    const posterOverlay = document.querySelector('.poster-overlay');
                    if (overlay) overlay.style.display = 'flex';
                    if (posterOverlay) posterOverlay.style.display = 'flex';
                  }}
                >
                  <source src="/gallery/Imseso.mp4" type="video/mp4" />
                  Your browser does not support the video tag.
                </video>
                {/* Poster Overlay - shown initially */}
                <div className="poster-overlay absolute inset-0 bg-black flex items-center justify-center">
                  <img
                    src="/gallery/video-thumbnail.jpg"
                    alt="Video thumbnail"
                    className="w-full h-full object-cover"
                  />
                </div>
                {/* Custom Play Button Overlay */}
                <div
                  className="video-overlay absolute inset-0 flex items-center justify-center bg-black bg-opacity-30 group-hover:bg-opacity-20 transition-all duration-300 z-10"
                  onClick={() => {
                    const video = document.getElementById('flood-relief-video');
                    const posterOverlay = document.querySelector('.poster-overlay');
                    if (video) {
                      video.play();
                    }
                    if (posterOverlay) {
                      posterOverlay.style.display = 'none';
                    }
                  }}
                >
                  <div className="w-16 h-16 md:w-20 md:h-20 bg-sky-500 rounded-full flex items-center justify-center shadow-lg hover:bg-sky-600 transition-colors duration-300">
                    <svg className="w-6 h-6 md:w-8 md:h-8 text-white ml-1" fill="currentColor" viewBox="0 0 20 20">
                      <path d="M8 5v10l8-5-8-5z" />
                    </svg>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* YouTube Videos Section */}
          {/* <div className="mt-8">
            <h3 className="text-xl md:text-2xl font-bold text-center text-sky-400 head-oswald mb-6">Related Videos</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="aspect-video bg-gray-200 rounded-lg shadow-lg overflow-hidden">
                <iframe
                  src="https://www.youtube.com/embed/jQ_bADGMi7c"
                  title="YouTube video"
                  frameBorder="0"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                  className="w-full h-full"
                ></iframe>
              </div>
              <div className="aspect-video bg-gray-200 rounded-lg shadow-lg overflow-hidden">
                <iframe
                  src="https://www.youtube.com/embed/2VM0IoX2w0s"
                  title="YouTube video"
                  frameBorder="0"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                  className="w-full h-full"
                ></iframe>
              </div>
              <div className="aspect-video bg-gray-200 rounded-lg shadow-lg overflow-hidden">
                <iframe
                  src="https://www.youtube.com/embed/npd_DsRLZtI"
                  title="YouTube video"
                  frameBorder="0"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                  className="w-full h-full"
                ></iframe>
              </div>
              <div className="aspect-video bg-gray-200 rounded-lg shadow-lg overflow-hidden">
                <iframe
                  src="https://www.youtube.com/embed/sgyTdpX2GFg"
                  title="YouTube video"
                  frameBorder="0"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                  className="w-full h-full"
                ></iframe>
              </div>
              <div className="aspect-video bg-gray-200 rounded-lg shadow-lg overflow-hidden md:col-span-2">
                <video
                  src="/gallery/ania.mp4"
                  controls
                  className="w-full h-full object-cover"
                  preload="metadata"
                >
                  Your browser does not support the video tag.
                </video>
              </div>
            </div>
          </div> */}
        </div>


      </div>
      {/* Second Section: Partner Organizations */}
      <div className="flex flex-col items-center mb-12 mt-12 px-4 md:px-0">
        <h1 className="text-3xl md:text-5xl font-extrabold text-sky-400 mb-8 md:mb-12 head-oswald tracking-wide animate-fade-up">Our Partner Organizations</h1>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 w-full max-w-6xl">
          {/* Card 1 */}
          <div className="glass-card p-8 hover:bg-slate-800 transition-all duration-300 group">
            <div className="h-2 w-20 bg-blue-500 mb-6 rounded-full group-hover:w-32 transition-all duration-300"></div>
            <h3 className="text-2xl font-bold text-white head-oswald mb-4">Foundation for Social Dialogue - Poland</h3>
            <p className="text-slate-300 leading-relaxed mb-6 font-light">
              The Foundation for Social Dialogue promotes Marshall B. Rosenberg's Nonviolent Communication, a transformative approach that fosters empathy, understanding, and peaceful conflict resolution in communities worldwide.
            </p>
            <a href="https://nvcfundacjazyrafy.pl" target="_blank" rel="noopener noreferrer">
              <button className="text-blue-600 dark:text-sky-400 font-bold hover:text-blue-800 dark:hover:text-sky-300 flex items-center space-x-2 transition-colors">
                <span>Visit Website</span>
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 8l4 4m0 0l-4 4m4-4H3" /></svg>
              </button>
            </a>
          </div>

          {/* Card 2 */}
          <div className="glass-card p-8 hover:bg-slate-800 transition-all duration-300 group">
            <div className="h-2 w-20 bg-blue-500 mb-6 rounded-full group-hover:w-32 transition-all duration-300"></div>
            <h3 className="text-2xl font-bold text-white head-oswald mb-4">Interplast UK (Charity)</h3>
            <p className="text-slate-300 leading-relaxed mb-6 font-light">
              Interplast UK is an International Organization of Plastic Surgeons and associated professionals who provide free reconstructive surgery for underprivileged patients in the developing world. Dr. Charles Viva is Co-Founder.
            </p>
            <button className="text-slate-500 cursor-default font-bold flex items-center space-x-2">
              <span>Partner</span>
            </button>
          </div>
        </div>
      </div>

      {/* Footer */}
      <FooterTab />
    </div>
  );
};

export default HomePage;