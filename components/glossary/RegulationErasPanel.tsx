'use client';

import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { useLocale } from 'next-intl';
import { AnimatePresence, LazyMotion, MotionConfig, domAnimation, m, useReducedMotion } from 'framer-motion';
import { Link } from '@/i18n/routing';
import { APEX_MOTION } from '@/lib/motion';

interface RegulationEra {
  year: number;
  code: string;
  shortEn: string;
  shortTr: string;
  titleEn: string;
  titleTr: string;
  focusEn: string;
  focusTr: string;
  mandateEn: string;
  mandateTr: string;
  reactionEn: string;
  reactionTr: string;
  impactMetrics: {
    downforceDelta: string;
    downforceDeltaTr: string;
    speedDelta: string;
    speedDeltaTr: string;
    enginePower: string;
    enginePowerTr: string;
    keyRisk: string;
    keyRiskTr: string;
  };
  iconicCar: string;
  iconicCarId?: string;
  tags: string[];
}

export const REGULATION_ERAS: readonly RegulationEra[] = [
  {
    year: 1994,
    code: 'REG_1994_SAFETY',
    shortEn: 'Wooden Plank',
    shortTr: 'Taban Tahtası',
    titleEn: '1994: The Electronic Purge & Wooden Plank',
    titleTr: '1994: Elektronik Temizlik ve Taban Tahtası',
    focusEn: 'Banning driver aids after the electronic peak; introducing the stepped floor.',
    focusTr: 'Elektronik zirvenin ardından sürüş desteklerinin yasaklanması ve basamaklı taban.',
    mandateEn:
      'Active suspension, traction control, and ABS were banned overnight. Following the tragic 1994 Imola weekend, the FIA mandated a 10mm jabroc (wooden) plank beneath the chassis with a strict 1mm wear tolerance to force higher ride heights.',
    mandateTr:
      'Aktif süspansiyon, çekiş kontrolü ve ABS bir gecede yasaklandı. Trajik 1994 Imola hafta sonunun ardından FIA, taban altına 10 mm kalınlığında ve en fazla 1 mm aşınma toleransı olan ahşap (jabroc) taban tahtasını zorunlu kılarak araçları yükselmeye zorladı.',
    reactionEn:
      'Teams pivoted from algorithmic hydraulic ride-height control to high-rake chassis geometry and stepped aerofoils.',
    reactionTr:
      'Takımlar algoritmik hidrolik süspansiyon yönetiminden yüksek eğimli (high-rake) şasi geometrisine ve basamaklı aerodinamiğe yöneldi.',
    impactMetrics: {
      downforceDelta: '-40% Initial Aero Drop',
      downforceDeltaTr: '-%40 İlk Basma Gücü Kaybı',
      speedDelta: '+1.5s Lap Time Reset',
      speedDeltaTr: '+1,5 sn Tur Süresi Artışı',
      enginePower: '750–820 bhp (3.5L V8/V10/V12)',
      enginePowerTr: '750–820 bg (3.5L V8/V10/V12)',
      keyRisk: 'Snap oversteer & bottoming out',
      keyRiskTr: 'Ani arkadan kayma ve taban vurması',
    },
    iconicCar: 'Williams FW16 / Benetton B194',
    tags: ['Safety Revolution', 'Plank Test', 'Passive Suspension'],
  },
  {
    year: 1998,
    code: 'REG_1998_NARROW',
    shortEn: 'Grooved Tyres',
    shortTr: 'Yivli Lastik',
    titleEn: '1998: Grooved Tyres & Narrow Track',
    titleTr: '1998: Yivli Lastikler ve Dar İz Genişliği',
    focusEn: 'Constraining mechanical cornering speeds via grooved rubber and 1800mm chassis.',
    focusTr: 'Yivli lastikler ve 1800 mm dar şasi ile mekanik viraj hızlarını dizginleme.',
    mandateEn:
      'Overall car width reduced from 2,000mm to 1,800mm. Slick tyres were replaced with grooved rubber (3 grooves front, 4 grooves rear; expanding to 4 all-round in 1999) to deliberately slash contact patch and lateral grip.',
    mandateTr:
      'Araç genişliği 2.000 mm\'den 1.800 mm\'ye daraltıldı. Düz slick lastikler yerini temas yüzeyini ve yanal tutuşu kısıtlamak amacıyla yivli lastiklere (önde 3, arkada 4 kanal) bıraktı.',
    reactionEn:
      'Adrian Newey packaged the McLaren MP4/13 with low center-of-gravity ballast and torsion bars to extract extreme mechanical stability from the narrower footprint.',
    reactionTr:
      'Adrian Newey, daralan tabandan maksimum stabilite çıkarmak için McLaren MP4/13\'ü alçak ağırlık merkezli balast ve burulma çubuklarıyla paketledi.',
    impactMetrics: {
      downforceDelta: '-15% Lateral Grip Slashed',
      downforceDeltaTr: '-%15 Yanal Tutuş Kaybı',
      speedDelta: '+2.0s Cornering Speed Loss',
      speedDeltaTr: '+2,0 sn Viraj Hızı Kaybı',
      enginePower: '780–800 bhp (3.0L V10)',
      enginePowerTr: '780–800 bg (3.0L V10)',
      keyRisk: 'High-speed rollover risk reduction',
      keyRiskTr: 'Yüksek hızlı takla riskinin düşürülmesi',
    },
    iconicCar: 'McLaren MP4/13',
    tags: ['Grooved Tyres', 'Narrow Track', 'Newey Architecture'],
  },
  {
    year: 2009,
    code: 'REG_2009_AERO_RESET',
    shortEn: 'Double Diffuser',
    shortTr: 'Çift Difüzör',
    titleEn: '2009: OWG Aero Reset & Double Diffuser',
    titleTr: '2009: OWG Aero Temizliği ve Çift Difüzör',
    focusEn: 'Eliminating winglets & bargeboards to promote overtaking; the Brawn GP loophole.',
    focusTr: 'Geçişleri artırmak için kanatçıkların temizlenmesi ve Brawn GP kural boşluğu.',
    mandateEn:
      'The Overtaking Working Group (OWG) stripped all bodywork winglets, chimneys, and flip-ups. Rear wings were narrowed and heightened, front wings widened to track limits. Slick tyres returned after an 11-year absence.',
    mandateTr:
      'Geçiş Çalışma Grubu (OWG); tüm gövde kulakçıklarını, bacaları ve yan kanatçıkları yasakladı. Arka kanat daraltılıp yükseltildi, ön kanat genişletildi. 11 yıllık aranın ardından slick lastikler geri döndü.',
    reactionEn:
      'Brawn GP, Toyota, and Williams discovered a loophole in the rear crash structure regulations, birthing the "Double Diffuser" that channeled high-velocity floor air into an upper deck.',
    reactionTr:
      'Brawn GP, Toyota ve Williams arka kaza yapısı kuralındaki boşluğu keşfederek taban altı havasını ikinci bir kata aktaran efsanevi "Çift Difüzör" (Double Diffuser) konseptini doğurdu.',
    impactMetrics: {
      downforceDelta: '+35% Gained via Double Diffuser',
      downforceDeltaTr: '+%35 Çift Difüzör Kazancı',
      speedDelta: '-0.8s Wake Disturbance Reduced',
      speedDeltaTr: '-0,8 sn Kirli Hava Etkisi Azalması',
      enginePower: '750 bhp (2.4L V8 @ 18,000 RPM)',
      enginePowerTr: '750 bg (2.4L V8 · 18.000 d/dk)',
      keyRisk: 'Diffuser legality protests',
      keyRiskTr: 'Difüzör yasallığı protestoları',
    },
    iconicCar: 'Brawn BGP 001',
    iconicCarId: 'brawn-bgp-001',
    tags: ['Double Diffuser', 'OWG Guidelines', 'Slick Tyres Return'],
  },
  {
    year: 2014,
    code: 'REG_2014_HYBRID',
    shortEn: 'V6 Hybrid',
    shortTr: 'V6 Hibrit',
    titleEn: '2014: The 1.6L V6 Turbo Hybrid Dawn',
    titleTr: '2014: 1.6L V6 Turbo Hibrit Şafağı',
    focusEn: 'Thermal efficiency revolution; integration of MGU-K and MGU-H power units.',
    focusTr: 'Termal verimlilik devrimi; MGU-K ve MGU-H hibrit güç ünitelerinin entegrasyonu.',
    mandateEn:
      'Naturally aspirated V8s replaced by 1.6-litre turbocharged V6 engines equipped with kinetic (MGU-K) and exhaust heat (MGU-H) energy recovery systems. Fuel flow was capped strictly at 100 kg/hour.',
    mandateTr:
      'Atmosferik V8 motorlar yerine kinetik (MGU-K) ve egzoz ısısı (MGU-H) geri kazanımına sahip 1.6 litre turboşarjlı V6 hibrit motorlara geçildi. Yakıt akışı saatte 100 kg ile sınırlandırıldı.',
    reactionEn:
      'Mercedes High Performance Powertrains engineered the "Split Turbo" (compressor at front, turbine at back linked by a shaft through the vee), destroying the competition for seven consecutive seasons.',
    reactionTr:
      'Mercedes, kompresörü öne ve türbini arkaya yerleştirip aralarından geçen bir mille bağlayan "Split Turbo" mimarisiyle yedi sezon sürecek mutlak bir dominasyon kurdu.',
    impactMetrics: {
      downforceDelta: 'Thermal Efficiency > 50%',
      downforceDeltaTr: '%50+ Termal Verimlilik',
      speedDelta: '+35% Fuel Consumption Reduction',
      speedDeltaTr: '%35 Daha Düşük Yakıt Tüketimi',
      enginePower: '850+ bhp -> 1,000+ bhp (Turbo Hybrid)',
      enginePowerTr: '850+ bg → 1.000+ bg (Turbo Hibrit)',
      keyRisk: 'Cooling packaging & battery thermal runaway',
      keyRiskTr: 'Soğutma paketlemesi ve batarya ısınması',
    },
    iconicCar: 'Mercedes-AMG F1 W05 Hybrid',
    tags: ['Turbo Hybrid', 'Split Turbo', 'Thermal Efficiency'],
  },
  {
    year: 2022,
    code: 'REG_2022_GROUND_EFFECT',
    shortEn: 'Ground Effect',
    shortTr: 'Zemin Etkisi',
    titleEn: '2022: Venturi Tunnels & Porpoising',
    titleTr: '2022: Venturi Tünelleri ve Yunuslama (Porpoising)',
    focusEn: 'Bringing back underfloor ground effect downforce to slash dirty aerodynamic wake.',
    focusTr: 'Kirli hava izini yok etmek için taban altı zemin etkisinin (Venturi) geri getirilmesi.',
    mandateEn:
      'Complex over-body bargeboards and winglets banned. Full-length underbody Venturi tunnels mandated to generate the majority of downforce directly from the floor, running on 18-inch low-profile Pirelli tyres.',
    mandateTr:
      'Karmaşık gövde üstü yan kanatçıklar yasaklandı. Basma gücünün büyük bölümünü doğrudan tabandan üretmek için Venturi tünelleri zorunlu kılındı ve 18 inç düşük profilli Pirelli lastiklerine geçildi.',
    reactionEn:
      'Extreme aerodynamic oscillation ("porpoising") devastated teams as underfloor airflow choked when the floor touched asphalt. Red Bull Racing\'s anti-dive suspension mastered ride height control.',
    reactionTr:
      'Taban asfalta yaklaştığında havanın aniden kopması sonucu oluşan şiddetli aerodinamik dalgalanma ("yunuslama / porpoising") takımları sarstı. Red Bull anti-dive süspansiyonla tabanı sabit tutmayı başardı.',
    impactMetrics: {
      downforceDelta: '+50% Underfloor Ground Effect Share',
      downforceDeltaTr: '+%50 Taban Altı Zemin Etkisi Payı',
      speedDelta: '-70% Trailing Dirty Air Wake',
      speedDeltaTr: '-%70 Takip Kirli Hava İzi',
      enginePower: '1,000+ bhp (E10 Biofuel)',
      enginePowerTr: '1.000+ bg (E10 Biyoyakıt)',
      keyRisk: 'Violent porpoising & driver spinal compression',
      keyRiskTr: 'Şiddetli yunuslama ve pilot omurga baskısı',
    },
    iconicCar: 'Red Bull RB18 / RB19',
    iconicCarId: 'redbull-rb19',
    tags: ['Ground Effect', 'Venturi Tunnels', 'Porpoising Solution'],
  },
  {
    year: 2026,
    code: 'REG_2026_ACTIVE_AERO',
    shortEn: 'Active Aero',
    shortTr: 'Aktif Aero',
    titleEn: '2026: Active Aero (X/Z-Mode) & 50/50 Electric',
    titleTr: '2026: Aktif Aero (X/Z-Modu) ve %50 Elektrik Gücü',
    focusEn: 'Active wing modes (Z-cornering, X-straightline), MGU-H elimination & 100% sustainable fuels.',
    focusTr: 'Virajda Z-Modu, düzlükte X-Modu aktif kanatlar; MGU-H iptali ve %100 sürdürülebilir yakıt.',
    mandateEn:
      'Cars feature movable front and rear wings with dual operational states (Z-Mode for maximum cornering downforce, X-Mode for low-drag straights). MGU-H removed; electric output tripling to 350kW (475 hp) for a 50/50 split with the combustion engine.',
    mandateTr:
      'Araçlar ön ve arka kanatta iki durumlu aktif aerodinamiğe (virajda maksimum basma için Z-Modu, düzlükte düşük sürtünme için X-Modu) sahip olacak. MGU-H kaldırıldı, elektrik motor gücü 350 kW\'a (475 hp) çıkarılarak içten yanmalı motorla 50/50 eşitlendi.',
    reactionEn:
      'Radical engine-mapping shifts requiring aerodynamic shedding on straights to compensate for reduced electrical harvesting capacity at top velocity.',
    reactionTr:
      'Düzlükte enerji geri kazanımını dengelemek için kanatları tamamen yatırıp sürtünmeyi sıfırlayan radikal aktif aerodinamik haritalama.',
    impactMetrics: {
      downforceDelta: '-30% Downforce / -55% Drag in X-Mode',
      downforceDeltaTr: 'X-Modu: -%30 Basma / -%55 Sürtünme',
      speedDelta: '350 kW (475 hp) Pure Electric Boost',
      speedDeltaTr: '350 kW (475 bg) Saf Elektrik Desteği',
      enginePower: '1,000+ bhp (100% Advanced Sustainable Fuel)',
      enginePowerTr: '1.000+ bg (%100 Sürdürülebilir Yakıt)',
      keyRisk: 'Energy deployment depletion at straight end',
      keyRiskTr: 'Düzlük sonunda elektrik enerjisinin tükenmesi',
    },
    iconicCar: 'Next-Gen 2026 Concept',
    tags: ['Active Aero', 'X-Mode', '100% Sustainable Fuel', '350kW MGU-K'],
  },
];

/** Center-to-center inset percentage for an N-column equal grid so the rail connects node centers exactly. */
export function getTimelineRailInsetPercent(count: number): number {
  return count > 0 ? 50 / count : 0;
}

/**
 * How rule changes shaped F1: keeps long regulatory text scannable by splitting eras into cards.
 * An equal-column timeline track connects node centers cleanly across every viewport, paired with
 * interruptible directional era transitions and structured impact telemetry cards.
 */
export function RegulationErasPanel() {
  const locale = useLocale();
  const isTr = locale === 'tr';
  const uid = useId();
  const reduceMotion = useReducedMotion();
  const [index, setIndex] = useState(() => Math.max(0, REGULATION_ERAS.findIndex((e) => e.year === 2022)));
  const [direction, setDirection] = useState(1);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const count = REGULATION_ERAS.length;
  const last = count - 1;
  const era = REGULATION_ERAS.at(index) ?? REGULATION_ERAS[0];
  const prevEra = index > 0 ? REGULATION_ERAS.at(index - 1) : undefined;
  const nextEra = index < last ? REGULATION_ERAS.at(index + 1) : undefined;

  const go = (next: number, focus = false) => {
    const clamped = Math.min(last, Math.max(0, next));
    if (clamped === index) return;
    setDirection(clamped > index ? 1 : -1);
    setIndex(clamped);
    if (focus) tabRefs.current.at(clamped)?.focus();
  };

  const onKey = (e: KeyboardEvent) => {
    let target: number | null = null;
    switch (e.key) {
      case 'ArrowRight':
        target = index + 1;
        break;
      case 'ArrowLeft':
        target = index - 1;
        break;
      case 'Home':
        target = 0;
        break;
      case 'End':
        target = last;
        break;
      default:
        return;
    }
    e.preventDefault();
    go(target, true);
  };

  const copy = isTr
    ? {
      eyebrow: 'Kural dönemleri · 1994–2026',
      title: 'Kural Değişiklikleri Sporu Nasıl Değiştirdi?',
      intro: 'FIA kural kitapçığı sporu kısıtlamak istedikçe mühendisler fiziğin sınırlarını yeniden çizdi.',
      rule: 'Kural ne dedi?',
      answer: 'Mühendisler nasıl cevap verdi?',
      impact: 'Ölçülen Etki',
      aero: 'Aerodinamik',
      speed: 'Hız / Güç Etkisi',
      power: 'Motor Gücü',
      risk: 'Kritik Risk',
      car: 'Dönemi Tanımlayan Araç',
      openCar: 'Aracı aç',
      prev: 'Önceki dönem',
      next: 'Sonraki dönem',
      eraLabel: 'Dönem',
    }
    : {
      eyebrow: 'Regulation eras · 1994–2026',
      title: 'How Regulations Shaped F1 Eras',
      intro: 'Every time the FIA attempted to slow cars down, engineers exploited physics to outsmart the rules.',
      rule: 'What the rule said',
      answer: 'How engineers answered',
      impact: 'Measured Impact',
      aero: 'Aerodynamics',
      speed: 'Speed / Power Effect',
      power: 'Engine Power',
      risk: 'Critical Risk',
      car: 'Era-Defining Car',
      openCar: 'Open the car',
      prev: 'Previous era',
      next: 'Next era',
      eraLabel: 'Era',
    };

  const metrics = [
    { label: copy.aero, value: isTr ? era.impactMetrics.downforceDeltaTr : era.impactMetrics.downforceDelta, warn: false },
    { label: copy.speed, value: isTr ? era.impactMetrics.speedDeltaTr : era.impactMetrics.speedDelta, warn: false },
    { label: copy.power, value: isTr ? era.impactMetrics.enginePowerTr : era.impactMetrics.enginePower, warn: false },
    { label: copy.risk, value: isTr ? era.impactMetrics.keyRiskTr : era.impactMetrics.keyRisk, warn: true },
  ];

  const railInsetPct = getTimelineRailInsetPercent(count);
  const progressRatio = last > 0 ? index / last : 0;

  const panelVariants = {
    enter: (dir: number) =>
      reduceMotion
        ? { opacity: 0 }
        : { opacity: 0, x: dir > 0 ? 22 : -22, filter: 'blur(4px)' },
    center: { opacity: 1, x: 0, filter: 'blur(0px)' },
    exit: (dir: number) =>
      reduceMotion
        ? { opacity: 0 }
        : { opacity: 0, x: dir > 0 ? -18 : 18, filter: 'blur(3px)' },
  };

  const stepBtn =
    'tactile-press inline-flex min-h-11 items-center gap-2 rounded-full border border-white/[0.08] bg-white/[0.03] px-3.5 text-xs font-medium text-text-mid transition-colors hover:border-white/20 hover:bg-white/[0.07] hover:text-text-hi disabled:pointer-events-none disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/70 sm:px-4 sm:text-sm';

  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">
        <section
          aria-labelledby={`${uid}-title`}
          className="relative isolate overflow-hidden rounded-[26px] border border-white/[0.09] bg-[linear-gradient(180deg,rgba(255,255,255,0.045)_0%,rgba(20,20,20,0.92)_42%,rgba(14,14,14,0.98)_100%)] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.1)] sm:p-7"
        >
          {/* Ambient era glow — subtle and strictly restrained */}
          <div
            aria-hidden
            className="pointer-events-none absolute -top-36 right-[-4rem] -z-10 h-72 w-[28rem] rounded-full opacity-[0.14] blur-[100px]"
            style={{ background: 'radial-gradient(circle, var(--accent) 0%, transparent 72%)' }}
          />

          {/* Header */}
          <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="max-w-2xl">
              <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-text-mid">
                <span className="h-1.5 w-1.5 rounded-full bg-accent" />
                {copy.eyebrow}
              </span>
              <h2
                id={`${uid}-title`}
                className="mt-3 font-condensed text-[clamp(1.65rem,3vw,2.25rem)] font-bold uppercase leading-[0.95] tracking-tight text-text-hi"
                style={{ fontFamily: 'var(--font-condensed)' }}
              >
                {copy.title}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-text-mid sm:text-[15px]">{copy.intro}</p>
            </div>

            <div className="hidden shrink-0 items-center gap-2 self-start rounded-full border border-white/[0.08] bg-black/35 px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.12em] text-text-low sm:inline-flex sm:self-end">
              <span className="text-text-hi tabular-nums">
                {String(index + 1).padStart(2, '0')} / {String(count).padStart(2, '0')}
              </span>
              <span aria-hidden className="text-white/20">·</span>
              <span className="text-text-mid">{String(era.year)}</span>
            </div>
          </header>

          {/* Precision Timeline Track (equal-column grid with exact center-to-center rail geometry) */}
          <div className="mt-6 rounded-2xl border border-white/[0.07] bg-black/30 px-1.5 py-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] sm:mt-7 sm:px-3 sm:py-4">
            <div className="relative">
              {/* Rail band: matches the exact h-7 node container at top-0 so top-1/2 bisects every dot center */}
              <div
                aria-hidden
                className="pointer-events-none absolute top-0 flex h-7 items-center"
                style={{
                  left: `${String(railInsetPct)}%`,
                  right: `${String(railInsetPct)}%`,
                }}
              >
                <div className="relative h-[2px] w-full overflow-hidden rounded-full bg-white/[0.11]">
                  <m.span
                    className="block h-full w-full origin-left rounded-full bg-[linear-gradient(90deg,rgba(255,24,1,0.4)_0%,var(--accent)_100%)]"
                    initial={false}
                    animate={{ scaleX: progressRatio }}
                    transition={reduceMotion ? APEX_MOTION.reduced : APEX_MOTION.spring}
                  />
                </div>
              </div>

              <div
                role="tablist"
                aria-label={copy.eyebrow}
                onKeyDown={onKey}
                className="relative grid grid-cols-6"
              >
                {REGULATION_ERAS.map((item, i) => {
                  const active = i === index;
                  const passed = i < index;
                  return (
                    <button
                      key={item.year}
                      ref={(el) => {
                        tabRefs.current.splice(i, 1, el);
                      }}
                      type="button"
                      role="tab"
                      id={`${uid}-tab-${String(item.year)}`}
                      aria-selected={active}
                      aria-controls={`${uid}-panel`}
                      tabIndex={active ? 0 : -1}
                      onClick={() => {
                        go(i);
                      }}
                      className="group tactile-press flex min-h-11 w-full flex-col items-center rounded-xl px-0.5 pb-1 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/70 sm:px-1"
                    >
                      {/* Node slot: exact h-7 height aligned with rail overlay */}
                      <span className="relative flex h-7 w-7 items-center justify-center">
                        {active ? (
                          <m.span
                            layoutId={`${uid}-active-ring`}
                            aria-hidden
                            className="absolute inset-0 rounded-full border border-accent/65 bg-accent/15 shadow-[0_0_16px_rgba(255,24,1,0.45)]"
                            transition={reduceMotion ? APEX_MOTION.reduced : APEX_MOTION.spring}
                          />
                        ) : null}
                        <m.span
                          aria-hidden
                          className={[
                            'relative z-10 block h-2.5 w-2.5 rounded-full transition-colors duration-200',
                            active
                              ? 'bg-accent ring-2 ring-white/80'
                              : passed
                                ? 'bg-accent/90 group-hover:bg-accent'
                                : 'border-[1.5px] border-white/35 bg-[#121212] group-hover:border-white/70',
                          ].join(' ')}
                          initial={false}
                          animate={{ scale: active ? 1.15 : passed ? 0.95 : 0.88 }}
                          transition={reduceMotion ? APEX_MOTION.reduced : APEX_MOTION.snappy}
                        />
                      </span>

                      <span
                        className={[
                          'mt-1.5 font-mono text-xs font-semibold tabular-nums transition-colors sm:text-[13px]',
                          active
                            ? 'text-text-hi'
                            : passed
                              ? 'text-text-mid group-hover:text-text-hi'
                              : 'text-text-low group-hover:text-text-mid',
                        ].join(' ')}
                      >
                        {item.year}
                      </span>

                      <span
                        className={[
                          'mt-0.5 hidden max-w-full truncate px-1 text-[10px] font-medium tracking-wide transition-colors md:block',
                          active ? 'text-accent-text' : 'text-text-low/80 group-hover:text-text-mid',
                        ].join(' ')}
                      >
                        {isTr ? item.shortTr : item.shortEn}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Active Era Content — interruptible directional cross-slide with stable layout stage */}
          <div
            id={`${uid}-panel`}
            role="tabpanel"
            aria-labelledby={`${uid}-tab-${String(era.year)}`}
            className="relative mt-6 overflow-hidden lg:min-h-[24.5rem]"
          >
            <AnimatePresence mode="popLayout" custom={direction} initial={false}>
              <m.article
                key={era.year}
                custom={direction}
                variants={panelVariants}
                initial="enter"
                animate="center"
                exit="exit"
                transition={
                  reduceMotion
                    ? APEX_MOTION.reduced
                    : {
                      x: APEX_MOTION.snappy,
                      opacity: { duration: 0.18, ease: 'easeOut' },
                      filter: { duration: 0.2, ease: 'easeOut' },
                    }
                }
                className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.52fr)_minmax(0,1fr)] lg:gap-7"
              >
                {/* Left: Editorial Narrative */}
                <div className="min-w-0">
                  <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                    <span
                      aria-hidden
                      className="pr-2.5 font-condensed text-[3.5rem] font-bold italic leading-[0.88] tracking-tight text-transparent sm:text-[4.75rem]"
                      style={{
                        fontFamily: 'var(--font-condensed)',
                        backgroundImage:
                          'linear-gradient(180deg, rgba(255,255,255,0.98) 12%, rgba(255,255,255,0.42) 100%)',
                        WebkitBackgroundClip: 'text',
                        backgroundClip: 'text',
                      }}
                    >
                      {era.year}
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-md border border-accent/25 bg-accent/10 px-2 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-accent-text">
                      <span className="h-1.5 w-1.5 rounded-full bg-accent" />
                      {isTr ? era.shortTr : era.shortEn}
                    </span>
                  </div>

                  <h3 className="mt-3 text-xl font-semibold leading-snug text-text-hi sm:text-2xl">
                    {isTr ? era.titleTr : era.titleEn}
                  </h3>
                  <p className="mt-2 max-w-[62ch] text-sm leading-relaxed text-text-mid sm:text-[15px]">
                    {isTr ? era.focusTr : era.focusEn}
                  </p>

                  {/* Two-step rule -> engineering answer spine (centered axis, zero clipping) */}
                  <ol className="relative ml-3 mt-6 flex flex-col gap-5 border-l border-white/[0.12] pl-7">
                    <li className="relative">
                      <span
                        aria-hidden
                        className="absolute -left-[2.5rem] top-0.5 flex h-6 w-6 items-center justify-center rounded-full border border-white/20 bg-[#141414] font-mono text-[11px] font-bold text-text-hi"
                      >
                        1
                      </span>
                      <h4 className="font-mono text-[11px] font-semibold uppercase tracking-[0.13em] text-text-low">
                        {copy.rule}
                      </h4>
                      <p className="mt-1.5 max-w-[64ch] text-sm leading-7 text-text sm:text-[15px]">
                        {isTr ? era.mandateTr : era.mandateEn}
                      </p>
                    </li>
                    <li className="relative">
                      <span
                        aria-hidden
                        className="absolute -left-[2.5rem] top-0.5 flex h-6 w-6 items-center justify-center rounded-full bg-accent font-mono text-[11px] font-bold text-white shadow-[0_0_12px_rgba(255,24,1,0.5)]"
                      >
                        2
                      </span>
                      <h4 className="font-mono text-[11px] font-semibold uppercase tracking-[0.13em] text-accent-text">
                        {copy.answer}
                      </h4>
                      <p className="mt-1.5 max-w-[64ch] text-sm leading-7 text-text sm:text-[15px]">
                        {isTr ? era.reactionTr : era.reactionEn}
                      </p>
                    </li>
                  </ol>

                  <div lang="en" className="mt-5 flex flex-wrap gap-1.5">
                    {era.tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 font-mono text-[11px] text-text-mid"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Right: Measured Impact Telemetry Cards */}
                <aside className="flex flex-col gap-3">
                  <h4 className="font-mono text-[11px] font-semibold uppercase tracking-[0.13em] text-text-low">
                    {copy.impact}
                  </h4>
                  <dl className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-1">
                    {metrics.map((mt) => (
                      <div
                        key={mt.label}
                        className={[
                          'relative flex flex-col-reverse overflow-hidden rounded-2xl border p-3.5 pl-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] transition-colors',
                          mt.warn
                            ? 'border-amber-400/25 bg-amber-400/[0.06]'
                            : 'border-white/[0.08] bg-white/[0.025]',
                        ].join(' ')}
                      >
                        <span
                          aria-hidden
                          className={[
                            'absolute inset-y-3 left-0 w-[2.5px] rounded-r-full',
                            mt.warn ? 'bg-amber-400/85' : 'bg-white/25',
                          ].join(' ')}
                        />
                        <dt
                          className={[
                            'mt-1 font-mono text-[11px] font-medium uppercase tracking-[0.08em]',
                            mt.warn ? 'text-amber-300/90' : 'text-text-low',
                          ].join(' ')}
                        >
                          {mt.label}
                        </dt>
                        <dd className="text-[15px] font-semibold leading-snug text-text-hi tabular-nums">
                          {mt.value}
                        </dd>
                      </div>
                    ))}
                  </dl>

                  <div className="mt-0.5 rounded-2xl border border-white/[0.09] bg-[linear-gradient(180deg,rgba(255,255,255,0.04)_0%,rgba(0,0,0,0.32)_100%)] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.07)]">
                    <span className="font-mono text-[11px] font-medium uppercase tracking-[0.1em] text-text-low">
                      {copy.car}
                    </span>
                    <p
                      lang="en"
                      className="mt-1 font-condensed text-xl font-bold uppercase leading-tight tracking-tight text-text-hi"
                      style={{ fontFamily: 'var(--font-condensed)' }}
                    >
                      {era.iconicCar}
                    </p>
                    {era.iconicCarId ? (
                      <Link
                        href={`/machinery/${era.iconicCarId}`}
                        className="tactile-press mt-2.5 inline-flex min-h-9 items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3.5 text-xs font-medium text-text-hi transition-colors hover:border-white/30 hover:bg-white/[0.12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/70"
                      >
                        {copy.openCar}
                        <span aria-hidden>→</span>
                      </Link>
                    ) : null}
                  </div>
                </aside>
              </m.article>
            </AnimatePresence>
          </div>

          {/* Footer Navigation */}
          <div className="mt-6 flex items-center justify-between gap-3 border-t border-white/[0.07] pt-4">
            <button
              type="button"
              onClick={() => {
                go(index - 1);
              }}
              disabled={index === 0}
              className={stepBtn}
              aria-label={copy.prev}
            >
              <span aria-hidden>←</span>
              <span className="tabular-nums">{prevEra ? prevEra.year : copy.prev}</span>
            </button>

            <div className="flex items-center gap-1.5" aria-hidden>
              {REGULATION_ERAS.map((item, i) => (
                <span
                  key={item.year}
                  className={[
                    'h-1.5 rounded-full transition-all duration-200',
                    i === index ? 'w-5 bg-accent' : i < index ? 'w-1.5 bg-white/35' : 'w-1.5 bg-white/15',
                  ].join(' ')}
                />
              ))}
            </div>

            <button
              type="button"
              onClick={() => {
                go(index + 1);
              }}
              disabled={index === last}
              className={stepBtn}
              aria-label={copy.next}
            >
              <span className="tabular-nums">{nextEra ? nextEra.year : copy.next}</span>
              <span aria-hidden>→</span>
            </button>
          </div>
        </section>
      </MotionConfig>
    </LazyMotion>
  );
}
