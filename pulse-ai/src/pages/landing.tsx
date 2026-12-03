import {
  ArrowDownRight,
  ArrowRight,
  BarChart3,
  Check,
  ClipboardList,
  HeartPulse,
  Sparkles,
} from "lucide-react";
import { Link } from "react-router-dom";
import { Brand } from "../components/brand";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";

const features = [
  {
    icon: HeartPulse,
    title: "Your health, connected",
    description: "Bring everyday wellness signals together in one clear, easy-to-understand view.",
  },
  {
    icon: Sparkles,
    title: "Insights that feel personal",
    description: "Turn your routines and goals into thoughtful guidance that fits your day.",
  },
  {
    icon: BarChart3,
    title: "Progress you can see",
    description: "Notice patterns over time and celebrate the small steps that add up.",
  },
];

function DashboardPreview() {
  return (
    <Card className="relative mx-auto w-full max-w-[470px] overflow-hidden border-white/70 bg-white/90 p-5 shadow-[0_32px_90px_-40px_rgba(15,86,79,0.35)] backdrop-blur sm:p-7">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-slate-500">Your weekly overview</p>
          <h2 className="mt-1 text-xl font-bold tracking-tight text-slate-950">A little more in rhythm</h2>
        </div>
        <span className="rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-800">This week</span>
      </div>
      <div className="mt-7 grid grid-cols-2 gap-3">
        <div className="rounded-2xl bg-[#f3f8f6] p-4">
          <div className="flex items-center gap-2 text-slate-500">
            <HeartPulse size={16} className="text-teal-700" aria-hidden="true" />
            <span className="text-xs font-medium">Daily check-ins</span>
          </div>
          <p className="mt-3 text-2xl font-bold text-slate-950">5 <span className="text-sm font-medium text-slate-400">of 7</span></p>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-200">
            <div className="h-full w-[72%] rounded-full bg-teal-600" />
          </div>
        </div>
        <div className="rounded-2xl bg-[#f3f8f6] p-4">
          <div className="flex items-center gap-2 text-slate-500">
            <Sparkles size={16} className="text-amber-500" aria-hidden="true" />
            <span className="text-xs font-medium">Your momentum</span>
          </div>
          <p className="mt-3 text-2xl font-bold text-slate-950">Steady</p>
          <p className="mt-1 text-xs text-teal-700">Small steps count</p>
        </div>
      </div>
      <div className="mt-4 rounded-2xl border border-slate-100 p-4">
        <div className="flex items-center justify-between">
          <p className="text-sm font-semibold text-slate-800">Your week at a glance</p>
          <span className="inline-flex items-center gap-1 text-xs font-medium text-teal-700">
            <ArrowDownRight size={14} aria-hidden="true" /> Your pace
          </span>
        </div>
        <div className="mt-5 flex h-24 items-end justify-between gap-2" aria-label="Illustrative weekly activity chart">
          {[40, 61, 48, 77, 58, 88, 68].map((height, index) => (
            <div key={index} className="flex h-full flex-1 flex-col items-center justify-end gap-2">
              <span
                className={`w-full max-w-7 rounded-t-lg ${index === 5 ? "bg-teal-700" : "bg-teal-100"}`}
                style={{ height: `${height}%` }}
              />
              <span className="text-[10px] text-slate-400">{["M", "T", "W", "T", "F", "S", "S"][index]}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="mt-4 flex items-center gap-3 rounded-2xl bg-[#f3f8f6] p-4">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-teal-700">
          <Check size={18} aria-hidden="true" />
        </span>
        <p className="text-xs leading-5 text-slate-600">
          <span className="font-semibold text-slate-800">A good thing to notice:</span> You made time for yourself 3 days in a row.
        </p>
      </div>
    </Card>
  );
}

export function LandingPage() {
  return (
    <div className="min-h-screen overflow-hidden bg-[#fbfcfb]">
      <header className="relative z-10 mx-auto flex w-full max-w-7xl items-center justify-between px-5 py-5 sm:px-8 lg:px-12">
        <Brand />
        <nav className="hidden items-center gap-8 md:flex" aria-label="Main navigation">
          <a href="#features" className="text-sm font-medium text-slate-600 transition hover:text-teal-700">Features</a>
          <a href="#how-it-works" className="text-sm font-medium text-slate-600 transition hover:text-teal-700">How it works</a>
          <Link to="/tasks/new" className="text-sm font-medium text-slate-600 transition hover:text-teal-700">Create a task</Link>
        </nav>
        <div className="flex items-center gap-2 sm:gap-3">
          <Button variant="ghost" size="sm" asChild>
            <Link to="/login">Log in</Link>
          </Button>
          <Button size="sm" asChild>
            <Link to="/register">Get started <ArrowRight size={15} aria-hidden="true" /></Link>
          </Button>
        </div>
      </header>

      <main>
        <section className="relative mx-auto grid max-w-7xl items-center gap-12 px-5 pb-20 pt-10 sm:px-8 sm:pt-16 lg:grid-cols-[1.03fr_0.97fr] lg:gap-8 lg:px-12 lg:pb-28 lg:pt-20">
          <div className="absolute -left-40 top-12 -z-0 h-80 w-80 rounded-full bg-teal-100/60 blur-3xl" />
          <div className="absolute right-0 top-0 -z-0 h-72 w-72 rounded-full bg-amber-100/50 blur-3xl" />
          <div className="relative z-10 max-w-xl">
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-teal-100 bg-white/80 px-3.5 py-2 text-xs font-semibold text-teal-800 shadow-sm">
              <span className="h-2 w-2 rounded-full bg-teal-500" />
              A more human way to care for you
            </div>
            <h1 className="text-4xl font-semibold leading-[1.08] tracking-[-0.045em] text-slate-950 sm:text-5xl lg:text-[4.25rem]">
              Your health,
              <br />
              <span className="text-teal-700">in your rhythm.</span>
            </h1>
            <p className="mt-6 max-w-lg text-base leading-7 text-slate-600 sm:text-lg sm:leading-8">
              Make sense of your everyday wellness with thoughtful insights, simple tracking, and a little more support along the way.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              <Button size="lg" asChild>
                <Link to="/register">Start your journey <ArrowRight size={17} aria-hidden="true" /></Link>
              </Button>
              <Button variant="outline" size="lg" asChild>
                <a href="#features">Explore features</a>
              </Button>
            </div>
            <div className="mt-8 flex items-center gap-3 text-sm text-slate-500">
              <div className="flex -space-x-2" aria-hidden="true">
                {["bg-[#d5a98b]", "bg-[#78988a]", "bg-[#e2bd82]"].map((color, index) => (
                  <span key={index} className={`flex h-8 w-8 items-center justify-center rounded-full border-2 border-[#fbfcfb] ${color} text-[10px] font-bold text-white`}>
                    {["A", "J", "M"][index]}
                  </span>
                ))}
              </div>
              <span>Small steps, made more meaningful.</span>
            </div>
          </div>
          <div className="relative z-10 px-1 sm:px-4 lg:px-0">
            <div className="absolute -inset-8 -z-10 rounded-[3rem] bg-gradient-to-br from-teal-100/60 via-transparent to-amber-100/60 blur-2xl" />
            <DashboardPreview />
            <div className="absolute -bottom-5 -left-1 flex items-center gap-2 rounded-xl border border-white bg-white px-4 py-3 shadow-lg sm:-left-7">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
                <Sparkles size={16} aria-hidden="true" />
              </span>
              <span className="text-xs font-semibold text-slate-700">Built around your day</span>
            </div>
          </div>
        </section>

        <section id="features" className="border-y border-slate-100 bg-white px-5 py-20 sm:px-8 lg:px-12 lg:py-24">
          <div className="mx-auto max-w-7xl">
            <div className="mx-auto max-w-2xl text-center">
              <p className="text-sm font-semibold uppercase tracking-[0.14em] text-teal-700">Wellness, made clearer</p>
              <h2 className="mt-3 text-3xl font-semibold tracking-[-0.035em] text-slate-950 sm:text-4xl">A little support goes a long way.</h2>
              <p className="mt-4 text-base leading-7 text-slate-600">Everything you need to build a healthier relationship with your everyday habits.</p>
            </div>
            <div className="mt-12 grid gap-5 md:grid-cols-3">
              {features.map(({ icon: Icon, title, description }, index) => (
                <Card key={title} className="border-slate-100 p-6 shadow-none transition duration-200 hover:-translate-y-1 hover:border-teal-100 hover:shadow-lg hover:shadow-teal-900/5 sm:p-7">
                  <span className={`flex h-12 w-12 items-center justify-center rounded-2xl ${index === 1 ? "bg-amber-50 text-amber-600" : "bg-teal-50 text-teal-700"}`}>
                    <Icon size={22} aria-hidden="true" />
                  </span>
                  <h3 className="mt-6 text-lg font-semibold text-slate-950">{title}</h3>
                  <p className="mt-2 text-sm leading-6 text-slate-600">{description}</p>
                </Card>
              ))}
            </div>
          </div>
        </section>

        <section id="how-it-works" className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-7 px-5 py-16 sm:px-8 md:flex-row md:items-center lg:px-12 lg:py-20">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.14em] text-teal-700">Your next step starts here</p>
            <h2 className="mt-3 max-w-xl text-3xl font-semibold tracking-[-0.035em] text-slate-950">Make room for a healthier you.</h2>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Button size="lg" asChild>
              <Link to="/tasks/new"><ClipboardList size={17} aria-hidden="true" /> Create a task</Link>
            </Button>
            <Button variant="outline" size="lg" asChild>
              <Link to="/register">Create your free account <ArrowRight size={17} aria-hidden="true" /></Link>
            </Button>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-100 bg-white px-5 py-6 sm:px-8 lg:px-12">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 sm:flex-row">
          <Brand />
          <p className="text-xs text-slate-500">© {new Date().getFullYear()} PulseWorks AI. Your wellbeing, your way.</p>
        </div>
      </footer>
    </div>
  );
}
