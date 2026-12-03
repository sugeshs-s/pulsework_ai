import { ArrowLeft, ArrowRight, Eye, EyeOff, LockKeyhole, Mail, UserRound } from "lucide-react";
import { useEffect, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Brand } from "../components/brand";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../components/ui/card";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { createAccount, signIn } from "../lib/auth";

function AuthLayout({ children, note }: { children: ReactNode; note: string }) {
  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#f5f8f6] px-4 py-10 sm:px-6">
      <div className="absolute -left-32 top-0 h-80 w-80 rounded-full bg-teal-100/60 blur-3xl" />
      <div className="absolute -bottom-24 -right-20 h-96 w-96 rounded-full bg-amber-100/50 blur-3xl" />
      <div className="relative z-10 w-full max-w-[440px]">
        <div className="mb-7 flex justify-center">
          <Brand />
        </div>
        <Card className="overflow-hidden border-white/80 shadow-[0_24px_70px_-35px_rgba(15,86,79,0.28)]">
          {children}
        </Card>
        <p className="mt-6 text-center text-xs leading-5 text-slate-500">{note}</p>
        <Link to="/" className="mx-auto mt-5 flex w-fit items-center gap-1.5 text-sm font-medium text-slate-500 transition hover:text-teal-800">
          <ArrowLeft size={15} aria-hidden="true" /> Back to home
        </Link>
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
}: {
  id: string;
  label: string;
  type?: string;
  placeholder: string;
  autoComplete?: string;
  icon: ReactNode;
  trailing?: ReactNode;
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
    <AuthLayout note="Your health journey is personal. Your information stays yours.">
      <CardHeader className="px-6 pb-3 pt-7 sm:px-8 sm:pt-8">
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-teal-50 text-teal-700">
          <LockKeyhole size={21} aria-hidden="true" />
        </div>
        <CardTitle className="text-2xl tracking-tight">Welcome back</CardTitle>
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
          <Button className="w-full" type="submit" disabled={busy}>
            {busy ? "Signing in..." : "Log in"} <ArrowRight size={16} aria-hidden="true" />
          </Button>
          {message && <p role="status" className="text-sm leading-5 text-amber-700">{message}</p>}
        </form>
        <p className="mt-6 text-center text-sm text-slate-500">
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
    if (password.length < 8) {
      setMessage("Password must be at least 8 characters.");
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
    <AuthLayout note="By creating an account, you agree to our Terms of Service and Privacy Policy.">
      <CardHeader className="px-6 pb-3 pt-7 sm:px-8 sm:pt-8">
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-teal-50 text-teal-700">
          <UserRound size={21} aria-hidden="true" />
        </div>
        <CardTitle className="text-2xl tracking-tight">Create your account</CardTitle>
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
              <div className="flex justify-center rounded-xl border border-slate-200 bg-slate-50 p-3">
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
          />
          <Field
            id="confirmPassword"
            label="Confirm password"
            type={showPassword ? "text" : "password"}
            placeholder="Enter your password again"
            autoComplete="new-password"
            icon={<LockKeyhole size={17} aria-hidden="true" />}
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
          <Button className="mt-2 w-full" type="submit" disabled={busy}>
            {busy ? "Creating account..." : "Create account"} <ArrowRight size={16} aria-hidden="true" />
          </Button>
          {message && <p role="status" className="text-sm leading-5 text-amber-700">{message}</p>}
        </form>
        <p className="mt-6 text-center text-sm text-slate-500">
          Already have an account?{" "}
          <Link to="/login" className="font-semibold text-teal-700 hover:text-teal-900">Log in</Link>
        </p>
      </CardContent>
    </AuthLayout>
  );
}
