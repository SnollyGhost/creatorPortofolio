import React from 'react';
import { motion } from "framer-motion";
import { Trophy, ExternalLink, GraduationCap, Atom, Globe } from 'lucide-react';
import { CREATOR_NAME, NAFYAD_INFO, STATS, CENTRAL_STATS } from '../lib/data';
import creatorImg from '../assets/creator.webp';

export const About = () => {
  return (
    <section
      id="about"
      aria-labelledby="about-heading"
      itemScope
      itemType="https://schema.org/Person"
      className="py-12 md:py-24 px-5 md:px-6 bg-[#050505]"
    >
      <meta itemProp="name" content="Nafyad Dachasa" />
      <meta itemProp="alternateName" content="NafTech" />
      <meta itemProp="jobTitle" content="Technology & AI Content Creator" />
      <meta itemProp="url" content="https://www.nafyad.tech/" />
      <div className="max-w-7xl mx-auto">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 lg:gap-20 items-center">
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            whileInView={{ opacity: 1, scale: 1 }}
            viewport={{ once: true }}
            className="relative"
          >
            <div className="aspect-[4/5] rounded-[40px] overflow-hidden border border-white/10 relative z-10 group">
              <img 
                src={creatorImg} 
                alt={`${CREATOR_NAME} - Creator & Strategist`}
                itemProp="image"
                className="w-full h-full object-cover grayscale hover:grayscale-0 transition-all duration-700 hover:scale-[1.02]"
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
              />
              {/* Dynamic ambient overlay with continuous slow breathing dark interval */}
              <motion.div 
                animate={{ opacity: [0.15, 0.55, 0.15] }}
                transition={{ duration: 6, repeat: Infinity, ease: "easeInOut" }}
                className="absolute inset-0 bg-gradient-to-t from-[#050505] via-transparent to-[#050505]/30 pointer-events-none mix-blend-multiply" 
              />
            </div>
            {/* Decorative Elements */}
            <div className="absolute -top-4 -right-4 w-32 h-32 bg-brand-purple/20 rounded-full blur-3xl pointer-events-none" />
            <div className="absolute -bottom-10 -left-10 w-48 h-48 bg-blue-500/10 rounded-full blur-3xl pointer-events-none" />
            
            <div className="absolute bottom-10 -right-10 glass p-6 rounded-2xl border-white/10 z-20 hidden md:block">
               <div className="text-[10px] font-bold text-brand-purple uppercase tracking-widest mb-1">Current Focus</div>
               <div className="text-sm font-display font-medium">Technology, Web3, and Space</div>
            </div>
          </motion.div>

          <div>
            <motion.div
              initial={{ opacity: 0, x: 20 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              className="text-brand-purple font-display font-medium tracking-[0.3em] uppercase text-[10px] mb-4"
            >
              The Visionary
            </motion.div>
            <motion.h2
              id="about-heading"
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              className="text-4xl md:text-6xl font-display font-light text-gradient mb-6 leading-[1.12] pb-1.5"
            >
              Beyond the <span className="italic font-serif text-brand-offwhite">Algorithm</span>.
            </motion.h2>
            
            <div className="space-y-6 text-white/60 font-light leading-relaxed text-base md:text-lg text-left">
              <div itemProp="description">
                <p>
                  I’m a <span className="text-white font-medium">Computer Science graduate</span> and founder of <span className="text-white font-medium underline decoration-brand-purple/40 underline-offset-4">NafTech</span> in <span className="text-white font-medium">Ethiopia</span>. I turn complex <span className="text-white font-medium">AI, blockchain, and space tech</span> into clear, research-backed videos with zero fluff.
                </p>
              </div>
              
              <motion.div 
                initial={{ opacity: 0, y: 10 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                className="pt-4 grid grid-cols-2 gap-8"
              >
                <div>
                   <div className="text-3xl font-display text-white mb-1">{STATS.totalFollowers}+</div>
                   <div className="text-[10px] uppercase tracking-widest text-white/30 font-bold">Total Community</div>
                </div>
                <div>
                   <div className="text-3xl font-display text-white mb-1">{CENTRAL_STATS.brandPartnershipsCount}+</div>
                   <div className="text-[10px] uppercase tracking-widest text-white/30 font-bold">Brand Partnerships</div>
                </div>
              </motion.div>

              {/* Key Milestones & Awards — Compact 2x2 Grid */}
              <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Telegram Digital Freedom Contest */}
                <motion.a
                  href="https://www.instagram.com/p/DaQgMMBNVQN/"
                  target="_blank"
                  rel="noopener noreferrer"
                  initial={{ opacity: 0, y: 10 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ delay: 0.08 }}
                  className="p-3.5 rounded-2xl bg-white/[0.02] border border-white/[0.08] flex items-center gap-3 group hover:border-amber-400/40 hover:bg-white/[0.04] transition-all duration-300 cursor-pointer"
                  aria-label="View Telegram Digital Freedom Contest Winning Video on Instagram"
                >
                  <div className="w-9 h-9 rounded-xl bg-amber-400/10 border border-amber-400/25 flex items-center justify-center flex-shrink-0 text-amber-400">
                    <Trophy className="w-4 h-4" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-semibold text-white group-hover:text-amber-300 transition-colors leading-snug">
                      Telegram Contest Winner
                    </div>
                    <div className="text-[10px] text-amber-300/80 font-mono truncate">
                      $200K Global Pool
                    </div>
                  </div>
                  <ExternalLink className="w-3.5 h-3.5 text-white/30 group-hover:text-amber-300 transition-colors flex-shrink-0" />
                </motion.a>

                {/* Bybit Africa Scholarship */}
                <motion.a
                  href="https://x.com/BybitAfrica/status/1984356213891744087?a=oG7Yt4t68QhrAkQzrD0&s=20"
                  target="_blank"
                  rel="noopener noreferrer"
                  initial={{ opacity: 0, y: 10 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ delay: 0.12 }}
                  className="p-3.5 rounded-2xl bg-white/[0.02] border border-white/[0.08] flex items-center gap-3 group hover:border-amber-400/40 hover:bg-white/[0.04] transition-all duration-300 cursor-pointer"
                  aria-label="Bybit Africa Scholarship Winner (#WSOT2025 #RewriteAndReshape)"
                >
                  <div className="w-9 h-9 rounded-xl bg-amber-400/10 border border-amber-400/25 flex items-center justify-center flex-shrink-0 text-amber-400">
                    <GraduationCap className="w-4 h-4" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-semibold text-white group-hover:text-amber-300 transition-colors leading-snug">
                      Bybit Africa Scholar
                    </div>
                    <div className="text-[10px] text-amber-300/80 font-mono truncate">
                      #WSOT2025
                    </div>
                  </div>
                  <ExternalLink className="w-3.5 h-3.5 text-white/30 group-hover:text-amber-300 transition-colors flex-shrink-0" />
                </motion.a>

                {/* ENEC / Russian Government Nuclear Scholarship */}
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ delay: 0.16 }}
                  className="p-3.5 rounded-2xl bg-white/[0.02] border border-white/[0.08] flex items-center gap-3 group hover:border-brand-purple/40 hover:bg-white/[0.04] transition-all duration-300"
                >
                  <div className="w-9 h-9 rounded-xl bg-brand-purple/10 border border-brand-purple/25 flex items-center justify-center flex-shrink-0 text-brand-purple">
                    <Atom className="w-4 h-4" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-semibold text-white group-hover:text-purple-300 transition-colors leading-snug">
                      ENEC Nuclear Scholar
                    </div>
                    <div className="text-[10px] text-purple-300/80 font-mono truncate">
                      MSc @ UrFU • Full Tuition
                    </div>
                  </div>
                </motion.div>

                {/* RNEA Ambassador 2026/2027 */}
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ delay: 0.2 }}
                  className="p-3.5 rounded-2xl bg-white/[0.02] border border-white/[0.08] flex items-center gap-3 group hover:border-brand-purple/40 hover:bg-white/[0.04] transition-all duration-300"
                >
                  <div className="w-9 h-9 rounded-xl bg-brand-purple/10 border border-brand-purple/25 flex items-center justify-center flex-shrink-0 text-brand-purple">
                    <Globe className="w-4 h-4" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-semibold text-white group-hover:text-purple-300 transition-colors leading-snug">
                      RNEA Ambassador
                    </div>
                    <div className="text-[10px] text-purple-300/80 font-mono truncate">
                      SMM Team • 23 Countries
                    </div>
                  </div>
                </motion.div>
              </div>


            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
