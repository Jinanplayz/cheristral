import React from 'react';
import PageMeta from '@/components/PageMeta.jsx';
import Header from '@/components/Header.jsx';
import Footer from '@/components/Footer.jsx';
import { m, useReducedMotion } from 'framer-motion';
import { Mail, Github, Linkedin, MapPin, Phone, ExternalLink } from 'lucide-react';

/**
 * Unlisted CV page at /ceo
 *
 * Nothing links here and it is marked noindex, so it will not turn up in search
 * results or by browsing the site. It is NOT private: the URL is public and
 * anyone who types /ceo can read it.
 *
 * That is why `phone` and `address` are blank below. Treat everything on this
 * page as readable by a stranger. Both are wired up and will render the moment
 * they are non-empty, so enabling them is a one-line change.
 *
 * EDIT ONLY THE `cv` OBJECT. Any field left as '' hides itself, and any empty
 * array skips its whole section. Any experience or achievement can take a
 * `links` array of { name, url }.
 */
const cv = {
  name: 'Ahnaf Saleque Jinan',
  title: 'Engineer and Specialist in the Gaming Industry',
  subtitle: 'Founder, CEO & Lead Developer, Cheristral Studio',

  location: 'Dhaka, Bangladesh',
  emails: ['ahnafsalequejinan@gmail.com', 'CEO@cheristral.com', 'Jinan@linghacks.tech'],
  discord: 'Jinanplayz',
  github: 'https://github.com/Jinanplayz',
  linkedin: '',

  // Deliberately empty. Read the note above before filling these in.
  phone: 'Contact Email for phone number',            
  address: 'Contact Email for address',

  // One string per paragraph.
  summary: [
    'Lead QA Engineer working across live game projects serving over 1.25 million ' +
      'monthly active players, focused on release stability, structured defect ' +
      'documentation and cross-functional delivery. Currently founding Cheristral ' +
      'Studio to build original PC and mobile titles.',
    'A quality-focused manager and developer: leading teams with clear processes ' +
      'and documentation, building the websites and internal tools they rely on, ' +
      'and testing everything properly before it reaches players or participants.',
  ],

  experience: [
    {
      role: 'Lead QA Engineer',
      org: 'Craftigames / Mexin Global Ventures',
      place: 'Amsterdam, Netherlands (Remote)',
      period: 'July 2023 — Present',
      links: [
        { name: 'Craftigames', url: 'https://craftigames.net' },
        { name: 'PikaNetwork', url: 'https://pika-network.net' },
        { name: 'JartexNetwork', url: 'https://jartexnetwork.com' },
      ],
      points: [
        'Collaborating in a remote, cross-functional team using Agile (Scrum) and Kanban (ClickUp/Trello/Jira) to deliver tasks on schedule. Contributed to LiveOps for game projects serving 1.25 million+ monthly active players across multiple platforms, working across dev and production server pipelines.',
        'Leading review processes across 24+ game projects, managing evaluations within weekly sprints (1–3 projects weekly) and extended review cycles for new and concept-stage projects. Collaborating closely with developers, configurators, product managers and a global player council to review over 150+ game projects.',
        'Solely responsible for the bug review process, ensuring clear communication and timely issue resolution. Leading regression and smoke testing across all game projects to maintain quality and release stability. Handling over 1k+ tickets a month, increasing bug reduction by up to 90%.',
        'Documenting bugs, issues, feedback and suggestions from multiple sources in a clear, structured format for conversion into actionable tasks. Compiled 35+ project documents to plan and provide insight for future initiatives. Communicating with Discord communities totalling 250k+ members.',
        'Playtesting and collaborating on beta tests with the player council to gather insight, bugs and actionable data. Converted 15k+ issues, bugs and pieces of feedback into actionable implementation tickets.',
        'Contributing to effective test plans and test cases focused on improving quality and player experience. Preparing sprint progress reports and documenting tooling feedback. Increased team efficiency by 40% and project delivery speed by 50%, raising overall project size capability.',
        'Contributing to player events, collaborating with moderation managers and staff teams on safety principles for younger audiences while respecting their privacy. Balancing game economies and expanding fair-play competition to increase retention by 80%.',
      ],
    },
    {
      role: 'Operations Co-Director',
      org: 'LingHacks (linghacks.tech), a Hack+ non-profit',
      place: '',
      period: 'September 2026 — Present',
      links: [
        { name: 'LingHacks', url: 'https://linghacks.tech' },
        { name: 'Hack+', url: 'https://hackplus.org' },
      ],
      about:
        'LingHacks is an international non-profit that brings maths and language together, introducing students to natural language processing through hackathons, workshops and clubs. It is a project of Hack+, a non-profit accelerator that gives student founders the legal, banking and financial infrastructure to launch their own non-profits and events.',
      points: [
        'Leading the operations team of 11 members.',
        'Working on the clubs system, including updated club forms and new policies.',
        'Working on updates to the LingHacks website.',
      ],
    },
  ],

  // `description`, `links`, `highlight` and `points` are each optional.
  otherExperiences: [
    {
      title: 'Cheristral Studio',
      meta: 'CEO & Lead Developer · 2026 — Present',
      description:
        'Creating an indie studio with select friends to produce high-quality games targeting PC and mobile. Currently learning Unity and 3D modelling and exploring project management solutions and game ideas. The goal for 2026 is to master the fundamentals and launch a first title in 2027. Genres: horror, co-op, multiplayer, action, thriller.',
    },
    {
      title: 'Lartsire Studios',
      meta: 'Founder, Developer & Game Designer · Present',
      description:
        'Founded a six-person team to design, build and launch original Roblox games. Currently in early development, with the focus on core gameplay loops, rapid prototyping, progression and economy design, and iterative playtesting ahead of a first launch and ongoing LiveOps.',
    },
    {
      title: 'SPSC STEMFEST 2026',
      meta: 'Organizer',
      links: [
        { name: 'STEMFEST on Instagram', url: 'https://www.instagram.com/spscstemfest2026/' },
        { name: 'Escape Room site', url: 'https://stemfest-escaperoom.pages.dev' },
      ],
      description:
        'Part of the event from the concept stage, when it was first planned as an interschool event, through to final execution and on-day operations.',
      highlight: {
        label: 'TV coverage',
        text: 'Coordinated with the news channel ATN Bangla to have the event covered and broadcast on TV.',
      },
      points: [
        ['Planning', 'Worked on proposals and VP discussions, event selection, timing, setup and the wider planning that led to the final execution.'],
        ['Web and internal tools', 'Built custom forms and a website for the event. Built a separate site with internal tools for the Escape Room, later adding timers, admin panels and a proper database.'],
        ['Registration', 'Tested the final registration site and forms, reported bugs and feedback, and worked with the sponsor to get them fixed. Helped verify payments and participant information after registrations.'],
        ['Media', 'Made the registration process video, an informal Project Display video and two Escape Room compilation videos, recording most of the Escape Room footage myself.'],
        ['Communication', 'Ran surveys and collected information from my class and juniors, and kept them informed about timings and event changes through regular updates. Resolved student and parent issues and queries throughout planning and the event itself.'],
        ['Event day', 'On site from before the start until the very end. Handled communication and logistics, helped run the Escape Room for the full senior section, troubleshot its website live, bought supplies, passed information between departments and coordinated with teachers.'],
        ['Junior engagement', 'Organized and led a treat for 6 sections of juniors to thank them for their active participation.'],
      ],
    },
    {
      title: 'Monument Valley 3',
      meta: 'Ustwo Games · Netflix Games · 2024',
      links: [{ name: 'Monument Valley site', url: 'https://www.monumentvalleygame.com' }],
      description: 'Pre-release QA playtesting on mobile.',
    },
    {
      title: 'King of Meat',
      meta: 'Glowmade · Amazon Games · 2025',
      links: [{ name: 'King of Meat on Steam', url: 'https://store.steampowered.com/app/1926980' }],
      description: 'Pre-release QA playtesting on PC.',
    },
    {
      title: 'Fortnite',
      meta: 'Epic Games × Antidote · 2024',
      links: [{ name: 'Fortnite site', url: 'https://www.fortnite.com' }],
      description: 'Pre-release QA playtesting across two update sessions.',
    },
  ],

  // Plain text, or { text, links } when there is something to link to.
  achievements: [
    {
      text: 'SPSC STEMFEST 2026 Project Display — Champions, for "VoiceFlow: AI-Assisted Speaking". A full public site with a demo and global usage, fully functional and live.',
      links: [{ name: 'VoiceFlow site', url: 'https://voiceflow-stemfest.pages.dev' }],
    },
    {
      text: 'NASA Hackathon — Team Leader of Astral Narrators.',
      links: [{ name: 'NASA Hackathon project', url: 'https://nasa-hackathon.pages.dev' }],
    },
    'Goethe Institut KIKUK 2.0 AI Competition — National Winner, 2026. Partnered with Cornelsen and Magazin für Technik.',
    'Scholastica Senior Vertical Hackathon 2025 — First place, for "Voice-based Fintech Budgeting with AI".',
    'LingHacks VII 2026 — Hackathon winner, for "VoiceFlow: AI-Assistive Speaking".',
    'Clarion Call Math Olympiad 2025 — Winner.',
    'Speaker at HDMUN IAEA (International Atomic Energy Agency) on humanitarian ideologies that impact our lives.',
  ],

  skills: {
    'Programming': ['Python', 'C#', 'JavaScript', 'HTML', 'CSS'],
    'QA & Production': ['Agile / Scrum', 'Kanban', 'Jira', 'ClickUp', 'Trello', 'Notion', 'Slack', 'Regression testing', 'Smoke testing', 'Playtesting', 'Test planning', 'Test case design', 'Bug triage', 'Release management', 'LiveOps', 'Game design', 'Game loop development', 'Game economy balancing', 'Player retention', 'Sprint planning', 'Backlog management', 'Team leadership', 'Stakeholder communication', 'Community management'],
    'AI tools': ['Claude', 'GPT / Gemini', 'ElevenLabs', 'Suno', 'Tripo3D', 'WAN', 'Cursor', 'Kommodo', 'WisprFlow', 'Canva AI', 'Higgsfield', 'n8n'],
  },

  education: [
    {
      qualification: 'O/A Levels',
      org: 'South Point School and College',
      period: 'Current',
    },
  ],

  languages: [
    { name: 'Bengali', level: 'C2' },
    { name: 'English', level: 'C1' },
    { name: 'Hindi / Urdu', level: 'B2' },
    { name: 'Deutsch', level: 'A2' },
  ],

  interests: [
    'Music creation',
    'Volunteering at educational institutions for STEM events',
    'Studying research papers',
  ],
};

// Lucide has no Discord mark, so this is the official logo. Takes the same props.
const DiscordIcon = ({ size = 24, ...props }) => (
  <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="currentColor" {...props}>
    <path d="M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z" />
  </svg>
);

const Section = ({ title, children, delay = 0, reduce }) => (
  <m.section
    initial={reduce ? { opacity: 1 } : { opacity: 0, y: 16 }}
    whileInView={{ opacity: 1, y: 0 }}
    viewport={{ once: true, margin: '-60px' }}
    transition={{ duration: reduce ? 0 : 0.4, delay: reduce ? 0 : delay }}
    className="mb-12 print:mb-5 print:break-inside-avoid"
  >
    <h2 className="text-xl md:text-2xl font-bold uppercase tracking-[0.2em] text-primary mb-6 pb-3 border-b border-primary/30 print:text-base print:mb-3 print:pb-1">
      {title}
    </h2>
    {children}
  </m.section>
);

const Bullet = ({ children }) => (
  <li className="text-sm md:text-base text-foreground/80 leading-relaxed pl-4 relative before:content-[''] before:absolute before:left-0 before:top-[0.6em] before:w-1.5 before:h-1.5 before:bg-primary/70 before:rounded-full print:text-[11px] print:leading-snug">
    {children}
  </li>
);

const LinkRow = ({ links, className = '' }) =>
  links?.length > 0 && (
    <div className={`flex flex-wrap gap-x-5 gap-y-1 print:gap-x-4 ${className}`}>
      {links.map(({ name, url }) => (
        <a
          key={url}
          href={url}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 py-1 text-sm font-bold text-primary underline-offset-4 hover:underline print:py-0 print:text-[11px]"
        >
          {name}
          <ExternalLink size={13} aria-hidden="true" className="print:hidden" />
        </a>
      ))}
    </div>
  );

const CeoPage = () => {
  const reduce = useReducedMotion();

  const contacts = [
    (cv.address || cv.location) && { key: 'loc', Icon: MapPin, label: cv.address || cv.location, href: null },
    ...(cv.emails ?? []).map((email) => ({ key: email, Icon: Mail, label: email, href: `mailto:${email}` })),
    // Only a real number becomes a tel: link. Placeholder text stays plain.
    cv.phone && { key: 'tel', Icon: Phone, label: cv.phone, href: /^\+?[\d\s()-]+$/.test(cv.phone) ? `tel:${cv.phone.replace(/\s/g, '')}` : null },
    cv.discord && { key: 'dc', Icon: DiscordIcon, label: cv.discord, prefix: 'Discord: ', href: null },
    cv.github && { key: 'gh', Icon: Github, label: 'GitHub', href: cv.github },
    cv.linkedin && { key: 'li', Icon: Linkedin, label: 'LinkedIn', href: cv.linkedin },
  ].filter(Boolean);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <PageMeta
        title={`${cv.name} - Cheristral Studio`}
        description={`${cv.title}.`}
        noIndex
      />

      <div className="print:hidden">
        <Header />
      </div>

      <main className="container mx-auto px-4 sm:px-6 lg:px-8 pt-32 pb-20 print:pt-0 print:pb-0 max-w-4xl">
        <m.header
          initial={reduce ? { opacity: 1 } : { opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduce ? 0 : 0.45 }}
          className="mb-14 print:mb-5"
        >
          <p className="text-xs font-bold uppercase tracking-[0.35em] text-primary mb-4 print:hidden">
            Curriculum Vitae
          </p>
          <h1
            className="text-4xl md:text-6xl font-bold uppercase tracking-wide mb-3 print:text-2xl print:mb-1"
            style={{ textShadow: '0 0 30px hsl(var(--primary)/0.35)' }}
          >
            {cv.name}
          </h1>
          <p className="text-lg md:text-xl text-muted-foreground font-medium print:text-sm">
            {cv.title}
          </p>
          {cv.subtitle && (
            <p className="text-base text-muted-foreground/80 mt-1 print:text-xs">
              {cv.subtitle}
            </p>
          )}

          <div className="flex flex-wrap gap-x-6 gap-y-3 text-sm mt-8 print:mt-3 print:text-[11px] print:gap-x-4">
            {contacts.map(({ key, Icon, label, prefix, href }) =>
              href ? (
                <a
                  key={key}
                  href={href}
                  target={href.startsWith('http') ? '_blank' : undefined}
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 text-muted-foreground hover:text-primary transition-colors"
                >
                  <Icon size={16} aria-hidden="true" className="print:hidden" />
                  {label}
                </a>
              ) : (
                <span key={key} className="inline-flex items-center gap-2 text-muted-foreground">
                  <Icon size={16} aria-hidden="true" className="print:hidden" />
                  {/* The icon is hidden from screen readers and print, so name the app there. */}
                  {prefix && <span className="sr-only print:not-sr-only">{prefix}</span>}
                  {label}
                </span>
              )
            )}
          </div>
        </m.header>

        {cv.summary?.length > 0 && (
          <Section title="Profile" delay={0.05} reduce={reduce}>
            <div className="space-y-4 print:space-y-2">
              {cv.summary.map((paragraph) => (
                <p key={paragraph} className="text-base md:text-lg leading-relaxed text-foreground/85 print:text-[11px] print:leading-snug">
                  {paragraph}
                </p>
              ))}
            </div>
          </Section>
        )}

        {cv.experience?.length > 0 && (
          <Section title="Professional Experience" delay={0.1} reduce={reduce}>
            <div className="space-y-8">
              {cv.experience.map((job) => (
                <div key={`${job.org}-${job.role}`} className="border-l-2 border-primary/40 pl-5 print:pl-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 mb-1">
                    <h3 className="text-lg font-bold print:text-sm">{job.role}</h3>
                    <span className="text-xs font-bold uppercase tracking-widest text-primary whitespace-nowrap print:text-[10px]">
                      {job.period}
                    </span>
                  </div>
                  <p className="text-sm text-muted-foreground mb-3 print:text-[11px] print:mb-2">
                    {job.org}
                    {job.place ? ` — ${job.place}` : ''}
                  </p>
                  {job.about && (
                    <p className="text-sm text-foreground/80 leading-relaxed mb-3 print:text-[11px] print:leading-snug print:mb-2">
                      {job.about}
                    </p>
                  )}
                  <LinkRow links={job.links} className="mb-3 print:mb-2" />
                  <ul className="space-y-2 print:space-y-1">
                    {job.points.map((point) => (
                      <Bullet key={point}>{point}</Bullet>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </Section>
        )}

        {cv.otherExperiences?.length > 0 && (
          <Section title="Other Experiences" delay={0.15} reduce={reduce}>
            <div className="space-y-6 print:space-y-3">
              {cv.otherExperiences.map((proj) => (
                <div key={proj.title} className="border-l-2 border-primary/40 pl-5 print:pl-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 mb-1">
                    <h3 className="text-base font-bold print:text-sm">{proj.title}</h3>
                    <span className="text-xs font-bold uppercase tracking-widest text-primary sm:whitespace-nowrap print:text-[10px]">
                      {proj.meta}
                    </span>
                  </div>
                  <p className="text-sm text-foreground/80 leading-relaxed print:text-[11px] print:leading-snug">
                    {proj.description}
                  </p>
                  <LinkRow links={proj.links} className="mt-2 print:mt-1" />
                  {proj.highlight && (
                    <div className="mt-4 px-4 py-3 border border-primary/50 bg-primary/10 text-sm md:text-base font-medium leading-relaxed print:mt-2 print:px-2 print:py-1 print:text-[11px] print:leading-snug">
                      <strong className="block text-xs font-bold uppercase tracking-[0.2em] text-primary mb-1 print:text-[10px]">
                        {proj.highlight.label}
                      </strong>
                      {proj.highlight.text}
                    </div>
                  )}
                  {proj.points?.length > 0 && (
                    <ul className="mt-4 space-y-2 print:mt-2 print:space-y-1">
                      {proj.points.map(([label, text]) => (
                        <Bullet key={label}>
                          <strong className="text-foreground">{label}:</strong> {text}
                        </Bullet>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          </Section>
        )}

        {cv.achievements?.length > 0 && (
          <Section title="Achievements" delay={0.2} reduce={reduce}>
            <ul className="space-y-2 print:space-y-1">
              {cv.achievements.map((item) => {
                const { text, links } = typeof item === 'string' ? { text: item } : item;
                return (
                  <Bullet key={text}>
                    {text}
                    <LinkRow links={links} />
                  </Bullet>
                );
              })}
            </ul>
          </Section>
        )}

        {Object.keys(cv.skills ?? {}).length > 0 && (
          <Section title="Skills" delay={0.25} reduce={reduce}>
            <div className="space-y-5 print:space-y-3">
              {Object.entries(cv.skills).map(([group, items]) => (
                <div key={group}>
                  <h3 className="text-xs font-bold uppercase tracking-[0.2em] text-muted-foreground mb-3 print:mb-1 print:text-[10px]">
                    {group}
                  </h3>
                  <div className="flex flex-wrap gap-2 print:gap-1">
                    {items.map((skill) => (
                      <span
                        key={skill}
                        className="px-3 py-1.5 text-xs font-bold uppercase tracking-wider border border-primary/40 text-foreground/90 bg-primary/5 print:px-2 print:py-0.5 print:text-[9px]"
                      >
                        {skill}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </Section>
        )}

        {cv.education?.length > 0 && (
          <Section title="Education" delay={0.3} reduce={reduce}>
            <div className="space-y-5 print:space-y-2">
              {cv.education.map((ed) => (
                <div
                  key={`${ed.org}-${ed.qualification}`}
                  className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1"
                >
                  <div>
                    <h3 className="text-base font-bold print:text-sm">{ed.qualification}</h3>
                    <p className="text-sm text-muted-foreground print:text-[11px]">{ed.org}</p>
                  </div>
                  <span className="text-xs font-bold uppercase tracking-widest text-primary whitespace-nowrap print:text-[10px]">
                    {ed.period}
                  </span>
                </div>
              ))}
            </div>
          </Section>
        )}

        {cv.languages?.length > 0 && (
          <Section title="Languages" delay={0.35} reduce={reduce}>
            <div className="flex flex-wrap gap-x-8 gap-y-3 print:gap-x-5">
              {cv.languages.map((lang) => (
                <div key={lang.name} className="flex items-baseline gap-2">
                  <span className="text-base font-bold print:text-xs">{lang.name}</span>
                  <span className="text-xs font-bold uppercase tracking-widest text-primary print:text-[10px]">
                    {lang.level}
                  </span>
                </div>
              ))}
            </div>
          </Section>
        )}

        {cv.interests?.length > 0 && (
          <Section title="Interests" delay={0.4} reduce={reduce}>
            <p className="text-sm md:text-base text-foreground/80 print:text-[11px]">
              {cv.interests.join(' · ')}
            </p>
          </Section>
        )}
      </main>

      <div className="print:hidden">
        <Footer />
      </div>
    </div>
  );
};

export default CeoPage;