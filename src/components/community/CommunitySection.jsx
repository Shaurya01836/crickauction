import FeedbackBoard from './FeedbackBoard';
import DevNote from './DevNote';

export default function CommunitySection() {
  return (
    <section
      id="community-section"
      aria-labelledby="community-heading"
      className="relative z-10 mx-auto my-10 w-full max-w-6xl scroll-mt-16 sm:my-14"
    >
      <h2 id="community-heading" className="mb-5 px-1 font-pixel text-2xl uppercase tracking-tight sm:text-3xl">
        Community <span className="text-emerald-200">updates</span>
      </h2>
      <div className="grid items-start gap-4 lg:grid-cols-[1.65fr_1fr] lg:gap-6">
        <FeedbackBoard />
        <DevNote />
      </div>
    </section>
  );
}
