import { ArrowLeft, ArrowRight, Check, Eye, EyeOff, LockKeyhole, Mail, Sparkles, UserRound } from "lucide-react";
import { useEffect, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Brand } from "../components/brand";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../components/ui/card";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { createAccount, signIn } from "../lib/auth";

function AuthLayout({
  children,
  note,
  eyebrow,
  headline,
  description,
}: {
  children: ReactNode;
  note: string;
  eyebrow: string;
  headline: string;
  description: string;
}) {
  return (
    <main className="relative min-h-screen overflow-hidden bg-[#f5f8f6]">
      <div className="pointer-events-none absolute -left-40 -top-32 h-[28rem] w-[28rem] rounded-full bg-teal-200/50 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-40 -right-32 h-[32rem] w-[32rem] rounded-full bg-amber-100/70 blur-3xl" />
      <div className="relative mx-auto grid min-h-screen w-full max-w-7xl items-center gap-8 px-4 py-8 sm:px-6 lg:grid-cols-[minmax(0,1.08fr)_minmax(400px,0.82fr)] lg:gap-12 lg:px-10 lg:py-10 xl:gap-16">
        <section className="relative hidden min-h-[620px] flex-col overflow-hidden rounded-[2rem] bg-gradient-to-br from-teal-950 via-teal-900 to-[#12433d] p-9 text-white shadow-[0_30px_90px_-40px_rgba(15,86,79,0.55)] lg:flex xl:p-12">
          <div className="pointer-events-none absolute -right-20 -top-20 h-72 w-72 rounded-full border border-white/10" />
          <div className="pointer-events-none absolute -right-5 -top-5 h-44 w-44 rounded-full border border-white/10" />
          <div className="relative">
            <Brand light />
          </div>
          <div className="relative mt-auto max-w-xl pb-8 pt-16">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3.5 py-2 text-xs font-semibold tracking-wide text-teal-50 backdrop-blur">
              <Sparkles size={14} aria-hidden="true" />
              {eyebrow}
            </div>
            <h1 className="mt-6 text-4xl font-semibold leading-[1.12] tracking-[-0.045em] xl:text-5xl">
              {headline}
            </h1>
            <p className="mt-5 max-w-lg text-base leading-7 text-teal-50/80">
              {description}
            </p>
            <ul className="mt-8 space-y-3">
              {[
                "Make progress at your own pace",
                "Turn ideas into clear next steps",
                "Keep the little wins visible",
              ].map((item) => (
                <li key={item} className="flex items-center gap-3 text-sm text-white/90">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white/10 text-teal-200">
                    <Check size={14} aria-hidden="true" />
                  </span>
                  {item}
                </li>
              ))}
            </ul>
          </div>
          <div className="relative mt-auto flex max-w-sm items-center gap-3 rounded-2xl border border-white/10 bg-white/10 px-4 py-4 backdrop-blur">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10 text-amber-200">
              <Sparkles size={18} aria-hidden="true" />
            </span>
            <p className="text-sm leading-5 text-white/85">
              <span className="font-semibold text-white">One small step</span> is a good place to begin.
            </p>
          </div>
        </section>

        <section className="relative z-10 mx-auto w-full max-w-[440px] lg:max-w-[460px]">
          <div className="mb-6 flex justify-center lg:hidden">
            <Brand />
          </div>
          <Card className="overflow-hidden border-white/90 bg-white/95 shadow-[0_30px_90px_-42px_rgba(15,86,79,0.38)] backdrop-blur">
            {children}
          </Card>
          <p className="mt-5 text-center text-xs leading-5 text-slate-500">{note}</p>
          <Link to="/" className="mx-auto mt-4 flex w-fit items-center gap-1.5 text-sm font-medium text-slate-500 transition hover:text-teal-800">
            <ArrowLeft size={15} aria-hidden="true" /> Back to home
          </Link>
        </section>
      </div>
    </main>
  );
}

function Field({
  id,
  label,
  type = "text",
  placeholder,
  autoComplete,
  icon,
  trailing,
  onChange,
  minLength,
  maxLength,
  pattern,
}: {
  id: string;
  label: string;
  type?: string;
  placeholder: string;
  autoComplete?: string;
  icon: ReactNode;
  trailing?: ReactNode;
  onChange?: (event: ChangeEvent<HTMLInputElement>) => void;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-slate-400">{icon}</span>
        <Input
          id={id}
          name={id}
          type={type}
          placeholder={placeholder}
          autoComplete={autoComplete}
          onChange={onChange}
          minLength={minLength}
          maxLength={maxLength}
          pattern={pattern}
          required
          className="pl-10"
        />
        {trailing}
      </div>
    </div>
  );
}

export function LoginPage() {
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const email = String(formData.get("email") ?? "");
    const password = String(formData.get("password") ?? "");

    setBusy(true);
    setMessage("");
    try {
      await signIn(email, password);
      navigate("/dashboard");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Sign-in failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout
      note="Your health journey is personal. Your information stays yours."
      eyebrow="Welcome back"
      headline="Pick up where you left off."
      description="Your routines, plans, and progress are ready when you are. Take the next step at a pace that feels right."
    >
      <CardHeader className="px-6 pb-4 pt-7 sm:px-8 sm:pt-8">
        <div className="mb-5 flex items-center justify-between">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-600 to-teal-800 text-white shadow-lg shadow-teal-700/20">
          <LockKeyhole size={21} aria-hidden="true" />
          </div>
          <span className="rounded-full bg-teal-50 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-teal-800">
            Secure login
          </span>
        </div>
        <CardTitle className="text-[1.7rem] tracking-[-0.035em]">Welcome back</CardTitle>
        <CardDescription>Log in to pick up where you left off.</CardDescription>
      </CardHeader>
      <CardContent className="px-6 pb-7 sm:px-8 sm:pb-8">
        <form className="space-y-5" onSubmit={handleSubmit}>
          <Field
            id="email"
            label="Email address"
            type="email"
            placeholder="you@example.com"
            autoComplete="email"
            icon={<Mail size={17} aria-hidden="true" />}
          />
          <Field
            id="password"
            label="Password"
            type={showPassword ? "text" : "password"}
            placeholder="Enter your password"
            autoComplete="current-password"
            icon={<LockKeyhole size={17} aria-hidden="true" />}
            trailing={
              <button
                type="button"
                onClick={() => setShowPassword((value) => !value)}
                className="absolute inset-y-0 right-3 flex items-center text-slate-400 transition hover:text-slate-700"
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            }
          />
          <div className="-mt-1 flex justify-end">
            <a href="mailto:help@pulseworks.ai?subject=Password%20reset" className="text-sm font-semibold text-teal-700 transition hover:text-teal-900">
              Forgot password?
            </a>
          </div>
          <Button className="w-full shadow-lg shadow-teal-700/15" type="submit" disabled={busy}>
            {busy ? "Signing in..." : "Log in"} <ArrowRight size={16} aria-hidden="true" />
          </Button>
          {message && <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-sm leading-5 text-amber-800">{message}</p>}
        </form>
        <p className="mt-7 border-t border-slate-100 pt-5 text-center text-sm text-slate-500">
          New to PulseWorks?{" "}
          <Link to="/register" className="font-semibold text-teal-700 hover:text-teal-900">Create an account</Link>
        </p>
      </CardContent>
    </AuthLayout>
  );
}

export function RegisterPage() {
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [profilePhotoPreview, setProfilePhotoPreview] = useState("");
  const [password, setPassword] = useState("");
  const navigate = useNavigate();

  useEffect(() => {
    return () => {
      if (profilePhotoPreview) URL.revokeObjectURL(profilePhotoPreview);
    };
  }, [profilePhotoPreview]);

  function handleProfilePhotoChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) {
      setProfilePhotoPreview("");
      return;
    }
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setMessage("Choose a JPEG, PNG, or WEBP profile photo.");
      event.target.value = "";
      setProfilePhotoPreview("");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setMessage("Profile photos must be 5 MB or smaller.");
      event.target.value = "";
      setProfilePhotoPreview("");
      return;
    }
    setMessage("");
    setProfilePhotoPreview((previous) => {
      if (previous) URL.revokeObjectURL(previous);
      return URL.createObjectURL(file);
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const fullName = String(formData.get("fullName") ?? "");
    const email = String(formData.get("email") ?? "");
    const password = String(formData.get("password") ?? "");
    const confirmPassword = String(formData.get("confirmPassword") ?? "");
    const profilePhotoValue = formData.get("profilePhoto");
    const profilePhoto = profilePhotoValue instanceof File && profilePhotoValue.size > 0
      ? profilePhotoValue
      : undefined;

    if (profilePhoto && !["image/jpeg", "image/png", "image/webp"].includes(profilePhoto.type)) {
      setMessage("Choose a JPEG, PNG, or WEBP profile photo.");
      return;
    }
    if (profilePhoto && profilePhoto.size > 5 * 1024 * 1024) {
      setMessage("Profile photos must be 5 MB or smaller.");
      return;
    }

    if (!fullName.trim()) {
      setMessage("Please enter your full name.");
      return;
    }
    if (
      password.length < 8 ||
      !/[a-z]/.test(password) ||
      !/[A-Z]/.test(password) ||
      !/[0-9]/.test(password) ||
      !/[^A-Za-z0-9]/.test(password)
    ) {
      setMessage("Use at least 8 characters with uppercase and lowercase letters, a number, and a special character.");
      return;
    }
    if (password !== confirmPassword) {
      setMessage("Those passwords don’t match. Please check and try again.");
      return;
    }

    setBusy(true);
    setMessage("");
    try {
      await createAccount(fullName, email, password, profilePhoto);
      navigate("/dashboard");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Account creation failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout
      note="By creating an account, you agree to our Terms of Service and Privacy Policy."
      eyebrow="A fresh start"
      headline="Make space for the small steps."
      description="Build simple routines, stay connected to what matters, and notice the progress you make along the way."
    >
      <CardHeader className="px-6 pb-4 pt-7 sm:px-8 sm:pt-8">
        <div className="mb-5 flex items-center justify-between">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-600 to-teal-800 text-white shadow-lg shadow-teal-700/20">
          <UserRound size={21} aria-hidden="true" />
          </div>
          <span className="rounded-full bg-teal-50 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-teal-800">
            Your space, your pace
          </span>
        </div>
        <CardTitle className="text-[1.7rem] tracking-[-0.035em]">Create your account</CardTitle>
        <CardDescription>A few details to get your wellness journey started.</CardDescription>
      </CardHeader>
      <CardContent className="px-6 pb-7 sm:px-8 sm:pb-8">
        <form className="space-y-4" onSubmit={handleSubmit}>
          <Field
            id="fullName"
            label="Full name"
            placeholder="Your name"
            autoComplete="name"
            icon={<UserRound size={17} aria-hidden="true" />}
          />
          <Field
            id="email"
            label="Email address"
            type="email"
            placeholder="you@example.com"
            autoComplete="email"
            icon={<Mail size={17} aria-hidden="true" />}
          />
          <div className="space-y-2">
            <Label htmlFor="profilePhoto">
              Profile photo <span className="font-normal text-slate-400">(optional)</span>
            </Label>
            {profilePhotoPreview && (
              <div className="flex justify-center rounded-2xl border border-teal-100 bg-gradient-to-br from-teal-50 to-white p-4">
                <img
                  src={profilePhotoPreview}
                  alt="Selected profile preview"
                  className="h-24 w-24 rounded-full object-cover"
                />
              </div>
            )}
            <Input
              id="profilePhoto"
              name="profilePhoto"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleProfilePhotoChange}
              className="h-auto cursor-pointer py-2.5 file:mr-3 file:rounded-lg file:border-0 file:bg-teal-50 file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-teal-800"
            />
            <p className="text-xs text-slate-500">JPEG, PNG, or WEBP; up to 5 MB.</p>
          </div>
          <Field
            id="password"
            label="Password"
            type={showPassword ? "text" : "password"}
            placeholder="Create a password"
            autoComplete="new-password"
            icon={<LockKeyhole size={17} aria-hidden="true" />}
            minLength={8}
            maxLength={72}
            onChange={(event) => setPassword(event.currentTarget.value)}
          />
          <div className="space-y-1 text-xs text-slate-500" aria-live="polite">
            <p>Password requirements</p>
            <ul className="grid gap-1 sm:grid-cols-2">
              {[
                ["At least 8 characters", password.length >= 8],
                ["Uppercase and lowercase", /[A-Z]/.test(password) && /[a-z]/.test(password)],
                ["A number", /[0-9]/.test(password)],
                ["A special character", /[^A-Za-z0-9]/.test(password)],
              ].map(([label, passed]) => (
                <li key={String(label)} className={passed ? "text-teal-700" : ""}>
                  {passed ? "✓" : "•"} {label}
                </li>
              ))}
            </ul>
          </div>
          <Field
            id="confirmPassword"
            label="Confirm password"
            type={showPassword ? "text" : "password"}
            placeholder="Enter your password again"
            autoComplete="new-password"
            icon={<LockKeyhole size={17} aria-hidden="true" />}
            minLength={8}
            maxLength={72}
            trailing={
              <button
                type="button"
                onClick={() => setShowPassword((value) => !value)}
                className="absolute inset-y-0 right-3 flex items-center text-slate-400 transition hover:text-slate-700"
                aria-label={showPassword ? "Hide passwords" : "Show passwords"}
              >
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            }
          />
          <Button className="mt-2 w-full shadow-lg shadow-teal-700/15" type="submit" disabled={busy}>
            {busy ? "Creating account..." : "Create account"} <ArrowRight size={16} aria-hidden="true" />
          </Button>
          {message && <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-sm leading-5 text-amber-800">{message}</p>}
        </form>
        <p className="mt-7 border-t border-slate-100 pt-5 text-center text-sm text-slate-500">
          Already have an account?{" "}
          <Link to="/login" className="font-semibold text-teal-700 hover:text-teal-900">Log in</Link>
        </p>
      </CardContent>
    </AuthLayout>
  );
}
