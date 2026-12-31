import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Home, ChevronRight, ShieldCheck, Mail, ExternalLink, Image as ImageIcon } from 'lucide-react';
import Footer from '../components/Footer';
import PageBackground from '../components/PageBackground';
import useDocumentTitle from '../hooks/useDocumentTitle';

const WIKIMEDIA_CREDITS = [
  ['Umesh Yadav', 'Dee03', 'CC BY-SA 3.0', 'Umesh_Yadav.jpg'],
  ['Vinay Kumar', 'Kolkata Knight Riders - Official', 'CC BY 3.0', 'Vinay_Kumar_(cricketer).jpg'],
  ['Zaheer Khan', 'Bollywood Hungama', 'CC BY 3.0', 'Zaheer_Khan_at_the_CPAA_show_2018_(cropped).jpg'],
  ['Albie Morkel', 'YellowMonkey/Blnguyen', 'CC BY-SA 4.0', 'Albie_Morkel_2.jpg'],
  ['Karn Sharma', 'NAPARAZZI', 'CC BY-SA 2.0', 'Karn_Sharma_2015.jpg'],
  ['Mahela Jayawardene', 'Amal316', 'CC BY-SA 4.0', 'Mahela_Jayawardene_3.JPG'],
  ['Prasidh Krishna', 'JaumeBG', 'CC BY-SA 4.0', 'Prasidh_Krishna.jpg'],
  ['T. Natarajan', 'Dee03', 'CC BY-SA 4.0', 'T_Natarajan.jpg'],
  ['Moeen Ali', 'www.davidmolloyphotography.com', 'CC BY 2.0', '2018.01.06.17.47.32-Moeen_Ali_(38876905344)_(cropped).jpg'],
  ['Morne Morkel', 'Nazly Ahmed', 'CC BY-SA 4.0', 'Morne_Morkel_as_Pakistan_bowling_coach_in_2023_(cropped).jpg'],
  ['Mitchell Marsh', 'www.davidmolloyphotography.com', 'CC BY 2.0', 'Mitchell_Marsh.jpg'],
  ['Ross Taylor', 'New Zealand Government', 'CC BY 4.0', 'Ross_Taylor_CNZM_(cropped).jpg'],
  ['Marco Jansen', 'EGilham', 'CC BY-SA 4.0', 'RSA_vs_AUS_Day_2_-_Marco_Jansen.jpg'],
  ['Cameron Green', 'EGilham', 'CC BY-SA 4.0', 'RSA_vs_AUS_Day_4-Cameron_Green-1.jpg'],
  ['Wanindu Hasaranga', '04 ATM 04', 'CC BY-SA 4.0', 'Waniya.jpg'],
  ['Lungi Ngidi', 'Storm machine', 'CC BY-SA 4.0', 'Lungi_Ngidi_2022.jpg'],
  ['Rasikh Salam', 'Wani Moomin', 'CC BY-SA 4.0', 'IG_20231222_080959.jpg'],
  ['Adam Zampa', 'Storm machine', 'CC BY-SA 4.0', 'Adam_Zampa_2023.jpg'],
  ['Sachin Baby', 'Adityadnair15', 'CC BY-SA 4.0', 'Sachin_baby.jpg'],
  ['Brad Hodge', 'NAPARAZZI', 'CC BY-SA 2.0', 'Brad_Hodge_2008.jpg'],
  ['Aditya Tare', 'Dee03', 'CC BY-SA 4.0', 'Aditya_Tare.jpg'],
  ['Azhar Mahmood', 'Kolkata Knight Riders - Official', 'CC BY 3.0', 'Azhar_Mahmood.jpg'],
  ['Unmukt Chand', 'Dee03', 'CC BY-SA 3.0', 'Unmukt_Chand.jpg'],
  ['Daniel Sams', 'Neb', 'CC BY-SA 4.0', 'Daniel_Sams_Batting.jpg'],
  ['Kyle Mayers', 'Calistemon', 'CC BY-SA 4.0', 'Kyle_Mayers_batting_at_Perth_Stadium,_First_Test_Australia_versus_West_Indies,_2_December_2022_08.jpg'],
  ['Harry Brook', 'Dave Morton', 'Public domain', 'Harry_Brook_County_cricket_cropped.jpg'],
  ['Suyash Prabhudessai', 'Saaksha TV', 'CC BY 3.0', 'Suyash_Prabhudessai.jpg'],
  ['Sohail Tanvir', 'Sophmaroc', 'CC BY-SA 4.0', 'Sohail_Tanvir_with_a_native_eagle_in_the_UAE.jpg'],
  ['Shahid Afridi', 'Shehbaz Sharif', 'CC BY 2.0', 'Shahid_Afridi_in_2017_(3x4_cropped).jpg'],
  ['Sikandar Raza', 'Storm machine', 'CC BY-SA 4.0', 'Sikandar_Raza_2022.jpg'],
  ['Sandeep Lamichhane', 'Deshsanchar', 'CC BY 3.0', 'Sandeep_Lamichhane_in_2018.png'],
  ['Misbah-ul-Haq', 'BBC Urdu', 'CC BY 3.0', 'Misbah-ul-Haq.png'],
  ['Mohammad Hafeez', 'Pakistan Cricket', 'CC BY 3.0', 'Mohammad_Hafeez_in_2017.png'],
  ['Salman Butt', 'AapNewsPK', 'CC BY 3.0', 'Salman_Butt_(2019)_1.jpg'],
  ["D'Arcy Short", 'www.davidmolloyphotography.com', 'CC BY 2.0', '2018.02.03.20.04.13-AUSvNZL_T20_NZL_innings,_SCG_(25557959457).jpg'],
  ['Shoaib Malik', 'Pakistan Cricket Board on Youtube', 'CC BY 3.0', 'Shoaib_Malik_answering_RAPID_FIRE_questions_(PCB)_01.jpg'],
  ['Kamran Akmal', 'NAPARAZZI', 'CC BY-SA 2.0', 'Kamran_Akmal_(2010).jpg'],
  ['Umar Gul', 'Khizer22', 'CC BY-SA 4.0', 'Khizer_Ahmed_and_Umar_Gul_(cropped).jpg'],
  ['Ashton Turner', 'NAPARAZZI', 'CC BY-SA 2.0', 'ASHTON_TURNER_(15520068750).jpg'],
  ['Reece Topley', 'Kyle Andrews', 'CC BY-SA 4.0', 'Reece_Topley_(cropped).png'],
  ['Josh Philippe', 'QWisps', 'CC BY-SA 4.0', '20261203_Philippe_(cropped).jpg'],
  ['Sumit Kumar', 'Wesleyworks05', 'CC BY-SA 4.0', 'Sumit_kumar3.jpg'],
  ['Tom Kohler-Cadmore', 'Dave Morton', 'Public domain', '1_35_Tom_Kohler-Cadmore.jpg'],
  ['Shoaib Akhtar', 'Khizer22', 'CC BY-SA 4.0', 'Khizer_Ahmed_and_mentor_Shoaib_Akhtar_(cropped).jpg'],
  ['TP Sudhindra', 'Tapoorva5', 'CC BY-SA 3.0', 'T_Sudhindra.jpg'],
  ['Gulbadin Naib', 'CRICKETNEXT', 'CC BY 3.0', 'Gulbadin_Naib.jpg'],
  ['Ryan Ninan', 'Rohaanalex', 'CC BY-SA 4.0', 'Ryan_Ninan.jpg'],
  ['Siddhesh Lad', 'Dee03', 'CC BY-SA 4.0', 'Siddhesh_Lad.jpg'],
  ['Younis Khan', 'Harrias', 'CC BY-SA 3.0', 'Younus_Khan_2010.jpg'],
  ['Mashrafe Mortaza', 'Nerston', 'CC BY-SA 4.0', 'Mashrafe_conference_3.jpg'],
  ['Mohammad Ashraful', 'Nurunnaby Chowdhury (Hasive)', 'CC BY-SA 4.0', 'মোহাম্মদ_আশরাফুল.jpg'],
  ['Michael Neser', 'DustyNail', 'CC BY-SA 4.0', '20251224_Michael_Neser_01.jpg'],
];

const PhotoCredits = () => {
  useDocumentTitle('Photo Credits & Attribution | CrickAuction', 'Attribution, licensing, and fair use disclosures for cricketer portraits on CrickAuction.');

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const [activeSection, setActiveSection] = useState('fan-disclaimer');

  const sections = [
    { id: 'fan-disclaimer', label: '1. Fan-Made Project Disclaimer' },
    { id: 'nominative-fair-use', label: '2. Purpose & Nominative Fair Use' },
    { id: 'wikimedia-commons', label: '3. Creative Commons & Wikimedia' },
    { id: 'public-roster', label: '4. Public Franchise & Editorial Headshots' },
    { id: 'fallback-initials', label: '5. Dynamic Initials Fallback Policy' },
    { id: 'takedown-procedure', label: '6. Notice & Takedown Requests' },
    { id: 'source-directory', label: '7. Summary of Sources & Licenses' },
  ];

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setActiveSection(entry.target.id);
          }
        });
      },
      { rootMargin: '-20% 0px -70% 0px' }
    );

    sections.forEach((s) => {
      const el = document.getElementById(s.id);
      if (el) observer.observe(el);
    });

    const handleScroll = () => {
      if ((window.innerHeight + window.scrollY) >= document.body.offsetHeight - 10) {
        setActiveSection(sections[sections.length - 1].id);
      }
    };
    window.addEventListener('scroll', handleScroll);

    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', handleScroll);
    };
  }, []);

  const scrollTo = (id) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
      setActiveSection(id);
    }
  };

  return (
    <div className="relative min-h-screen bg-transparent text-[#E5E5E5] font-sans selection:bg-white/20 selection:text-white flex flex-col">
      <PageBackground showArt={false} />

      {/* Header */}
      <header className="sticky top-0 z-50 bg-black/70 backdrop-blur-md border-b border-white/10 px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between">
        <div className="flex items-center gap-2 text-xs font-medium tracking-wide">
          <Link to="/" className="text-gray-400 hover:text-white transition-colors flex items-center gap-1.5">
            <Home size={14} />
            <span>Home</span>
          </Link>
          <ChevronRight size={14} className="text-gray-600" />
          <span className="text-gray-500">Legal</span>
          <ChevronRight size={14} className="text-gray-600" />
          <span className="text-white">Photo Credits</span>
        </div>
      </header>

      <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 flex flex-col lg:flex-row gap-8 lg:gap-24 items-start w-full flex-1">
        {/* Left TOC - desktop */}
        <aside className="hidden lg:block w-64 shrink-0 sticky top-28">
          <h3 className="text-white font-semibold text-sm mb-4">On this page</h3>
          <nav className="flex flex-col gap-2.5 border-l border-white/10">
            {sections.map((s) => (
              <button
                key={s.id}
                onClick={() => scrollTo(s.id)}
                className={`text-sm text-left pl-4 -ml-[1px] border-l ${
                  activeSection === s.id
                    ? 'border-slate-400/70 text-white font-medium'
                    : 'border-transparent text-gray-400 hover:text-gray-200 hover:border-white/30'
                } transition-colors`}
              >
                {s.label}
              </button>
            ))}
          </nav>
        </aside>

        {/* Main Content */}
        <main className="flex-1 max-w-3xl w-full pb-16 sm:pb-20">
          {/* Mobile TOC */}
          <details className="lg:hidden mb-6 border border-white/10 rounded-md p-4 bg-white/[0.01]">
            <summary className="cursor-pointer text-sm font-medium text-white">On this page</summary>
            <nav className="flex flex-col gap-2 mt-3 border-l border-white/10">
              {sections.map((s) => (
                <button
                  key={s.id}
                  onClick={() => scrollTo(s.id)}
                  className={`text-sm text-left pl-3 -ml-[1px] border-l ${
                    activeSection === s.id ? 'border-slate-400/70 text-white' : 'border-transparent text-gray-400'
                  } transition-colors`}
                >
                  {s.label}
                </button>
              ))}
            </nav>
          </details>

          {/* Heading */}
          <div className="mb-8 sm:mb-12 border-b border-white/10 pb-6 sm:pb-8">
            <h1 className="text-3xl sm:text-4xl font-black uppercase tracking-tight text-white font-pixel mb-3">
              Player Photo Credits & Attribution
            </h1>
            <p className="text-sm text-gray-400 leading-relaxed">
              Disclosures regarding image licensing, source attribution, and fair use identification of cricketers on the CrickAuction platform.
            </p>
          </div>

          <div className="space-y-10 sm:space-y-12 text-sm sm:text-base leading-relaxed text-gray-300">
            {/* Section 1 */}
            <section id="fan-disclaimer" className="space-y-3">
              <h2 className="text-lg sm:text-xl font-bold text-white flex items-center gap-2">
                <span className="text-slate-400 font-pixel">1.</span> Fan-Made Independent Project
              </h2>
              <p>
                <strong>CrickAuction</strong> (accessible at <code className="bg-white/10 px-1 py-0.5 rounded text-white text-xs">crickauction.in</code>) is an independent, non-commercial, fan-made cricket auction strategy simulator.
              </p>
              <p>
                CrickAuction is <strong>not affiliated with, associated with, authorized by, sponsored by, or endorsed by</strong> the Board of Control for Cricket in India (BCCI), the Indian Premier League (IPL), the International Cricket Council (ICC), or any official franchise, team owner, or tournament organizer.
              </p>
            </section>

            {/* Section 2 */}
            <section id="nominative-fair-use" className="space-y-3">
              <h2 className="text-lg sm:text-xl font-bold text-white flex items-center gap-2">
                <span className="text-slate-400 font-pixel">2.</span> Purpose & Nominative Fair Use
              </h2>
              <p>
                Photographic portraits displayed across the simulator are included strictly for the informational purpose of identifying real-world cricketers participating in fantasy auction lots.
              </p>
              <p>
                All photographs remain the property of their respective creators, photographers, and rights holders. Use of these portraits constitutes non-commercial, descriptive <em>nominative fair use</em>. Images may be cropped or scaled into standardized UI card frames to maintain visual legibility on mobile and desktop devices.
              </p>
            </section>

            {/* Section 3 */}
            <section id="wikimedia-commons" className="space-y-3">
              <h2 className="text-lg sm:text-xl font-bold text-white flex items-center gap-2">
                <span className="text-slate-400 font-pixel">3.</span> Creative Commons & Wikimedia Attribution
              </h2>
              <p>
                Numerous player portraits are sourced from <a href="https://commons.wikimedia.org" target="_blank" rel="noopener noreferrer" className="text-white underline underline-offset-4 hover:text-slate-300">Wikimedia Commons</a> and Wikipedia under their respective open-access licenses, including:
              </p>
              <ul className="list-disc pl-5 space-y-1.5 text-gray-400 text-sm">
                <li><strong className="text-white">Creative Commons Attribution-ShareAlike 4.0 International (CC BY-SA 4.0)</strong></li>
                <li><strong className="text-white">Creative Commons Attribution 3.0 Unported (CC BY 3.0)</strong></li>
                <li><strong className="text-white">Creative Commons CC0 1.0 Universal Public Domain Dedication</strong></li>
                <li><strong className="text-white">Government of India Open Data / PMO Public Release (GODL-India)</strong></li>
              </ul>
              <p className="text-sm">
                Each Wikimedia-hosted photograph is attributed to its respective author as cataloged on Wikimedia Commons. In accordance with license requirements, images are provided without alteration to their original legal terms.
              </p>
              <details className="border border-white/10 rounded-xl bg-white/[0.02] p-4">
                <summary className="cursor-pointer text-sm font-medium text-white select-none">
                  Wikimedia Commons Additions ({WIKIMEDIA_CREDITS.length} portraits)
                </summary>
                <div className="mt-3 max-h-80 overflow-y-auto overflow-x-auto">
                  <table className="w-full text-left text-xs text-gray-300">
                    <thead className="sticky top-0 bg-[#0c0d10] border-b border-white/10 text-white uppercase text-[10px] tracking-wider">
                      <tr>
                        <th className="py-2 pr-3">Player</th>
                        <th className="py-2 pr-3">Author</th>
                        <th className="py-2 pr-3">License</th>
                        <th className="py-2">Source</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {WIKIMEDIA_CREDITS.map(([player, author, license, file]) => (
                        <tr key={file}>
                          <td className="py-1.5 pr-3 text-white font-medium whitespace-nowrap">{player}</td>
                          <td className="py-1.5 pr-3 text-gray-400">{author}</td>
                          <td className="py-1.5 pr-3 text-emerald-400 font-mono whitespace-nowrap">{license}</td>
                          <td className="py-1.5 whitespace-nowrap">
                            <a
                              href={`https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file)}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-gray-300 hover:text-white underline"
                            >
                              Commons <ExternalLink size={10} />
                            </a>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
              <p className="text-sm">
                Where CC-licensed photography is unavailable, CrickAuction uses locally hosted stylized cricket illustrations (plain jerseys with no team crests or sponsor marks) or manually submitted reference photographs (such as Devdutt Padikkal and Akash Deep). Any creator or rights holder seeking updated credit or removal can use the takedown process in Section 6.
              </p>
            </section>

            {/* Section 4 */}
            <section id="public-roster" className="space-y-3">
              <h2 className="text-lg sm:text-xl font-bold text-white flex items-center gap-2">
                <span className="text-slate-400 font-pixel">4.</span> Public Franchise & Editorial Headshots
              </h2>
              <p>
                Certain headshots identify cricketers through publicly accessible media assets published on official team rosters and editorial cricket archives.
              </p>
              <p className="text-sm">
                These reference portraits are displayed solely for genuine player identification. Portrait uniforms or jersey trims may reflect previous tournament editions and do not imply current sponsorship or contractual affiliation.
              </p>
            </section>

            {/* Section 5 */}
            <section id="fallback-initials" className="space-y-3">
              <h2 className="text-lg sm:text-xl font-bold text-white flex items-center gap-2">
                <span className="text-slate-400 font-pixel">5.</span> Dynamic Client-Side Initials Fallback
              </h2>
              <p>
                To prevent mismatched, unauthorized, or inaccurate photos, CrickAuction does not use unverified automated web scrapers.
              </p>
              <p>
                If a photograph is unavailable, encounters a network error, or has been removed, the platform renders a clean, local vector badge displaying the cricketer&apos;s initials. This fallback executes purely in the browser with zero external server dependencies.
              </p>
            </section>

            {/* Section 6 */}
            <section id="takedown-procedure" className="space-y-3 border border-white/10 rounded-xl p-5 sm:p-6 bg-white/[0.02]">
              <h2 className="text-lg sm:text-xl font-bold text-white flex items-center gap-2">
                <ShieldCheck className="text-emerald-400" size={20} />
                <span>6. Notice & Takedown Procedure</span>
              </h2>
              <p className="text-sm">
                CrickAuction takes intellectual property rights seriously and operates in full compliance with applicable notice-and-takedown guidelines.
              </p>
              <p className="text-sm">
                If you are a photographer, creator, agency, or player representative and believe that any portrait used on CrickAuction infringes your copyright or requires updated attribution, please contact us with:
              </p>
              <ol className="list-decimal pl-5 space-y-1 text-sm text-gray-400">
                <li>The name of the cricketer and URL where the image appears on CrickAuction.</li>
                <li>Proof of copyright ownership or authorized representation.</li>
                <li>Your preferred action: updated credit line, replacement with an alternate image, or complete removal.</li>
              </ol>
              <div className="pt-2">
                <a
                  href="mailto:shaurya01836@gmail.com?subject=Photo%20Credit%20/%20Takedown%20Inquiry"
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-white font-medium text-xs tracking-wider uppercase transition-colors"
                >
                  <Mail size={14} />
                  <span>Contact: shaurya01836@gmail.com</span>
                </a>
              </div>
              <p className="text-xs text-gray-500 pt-1">
                All legitimate takedown or credit requests are acknowledged and resolved promptly, typically within 24 to 48 hours.
              </p>
            </section>

            {/* Section 7 */}
            <section id="source-directory" className="space-y-4">
              <h2 className="text-lg sm:text-xl font-bold text-white flex items-center gap-2">
                <span className="text-slate-400 font-pixel">7.</span> Summary of Sources & Licenses
              </h2>
              <div className="overflow-x-auto border border-white/10 rounded-xl">
                <table className="w-full text-left text-xs sm:text-sm text-gray-300">
                  <thead className="bg-white/5 border-b border-white/10 text-white uppercase text-[10px] tracking-wider font-semibold">
                    <tr>
                      <th className="py-3 px-4">Category</th>
                      <th className="py-3 px-4">Primary Source</th>
                      <th className="py-3 px-4">License / Basis</th>
                      <th className="py-3 px-4">Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    <tr>
                      <td className="py-3 px-4 font-medium text-white">Creative Commons Portraits</td>
                      <td className="py-3 px-4">Wikimedia Commons / Wikipedia</td>
                      <td className="py-3 px-4 text-emerald-400 font-mono text-xs">CC BY-SA 4.0 / CC BY 3.0 / CC0</td>
                      <td className="py-3 px-4 text-gray-400">Open-access contributor photography</td>
                    </tr>
                    <tr>
                      <td className="py-3 px-4 font-medium text-white">Public Reference Headshots</td>
                      <td className="py-3 px-4">Public franchise & tournament rosters</td>
                      <td className="py-3 px-4 text-amber-400 font-mono text-xs">Nominative Fair Use</td>
                      <td className="py-3 px-4 text-gray-400">Descriptive identification for mock lots</td>
                    </tr>
                    <tr>
                      <td className="py-3 px-4 font-medium text-white">Missing Image Fallback</td>
                      <td className="py-3 px-4">Client-Side Procedural Vector</td>
                      <td className="py-3 px-4 text-sky-400 font-mono text-xs">Proprietary (In-Code)</td>
                      <td className="py-3 px-4 text-gray-400">Dynamic player initials; 0 external calls</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </main>
      </div>

      <Footer />
    </div>
  );
};

export default PhotoCredits;

