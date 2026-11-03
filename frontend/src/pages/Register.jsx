import { useState } from "react";
import { Link } from "react-router-dom";
import {
  UserRound,
  Mail,
  Lock,
  Eye,
  EyeOff,
  Code2,
  Users,
  GitPullRequest,
} from "lucide-react";

import api from "../services/api";

function Register() {
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    password: "",
    confirmPassword: "",
  });

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  // Handle input changes
  const handleChange = (e) => {
    const { name, value } = e.target;

    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));

    setMessage("");
    setSuccess(false);
  };

  // Handle registration
  const handleSubmit = async (e) => {
    e.preventDefault();

    setMessage("");
    setSuccess(false);

    // Check password confirmation
    if (formData.password !== formData.confirmPassword) {
      setMessage("Passwords do not match.");
      return;
    }

    setIsLoading(true);

    try {
      // Send only the fields accepted by backend
      const { name, email, password } = formData;

      const response = await api.post("/auth/register", {
        name,
        email,
        password,
      });

      setSuccess(true);

      setMessage(
        response.data.message || "Registration successful! You can now log in."
      );

      // Reset form
      setFormData({
        name: "",
        email: "",
        password: "",
        confirmPassword: "",
      });
    } catch (error) {
      console.error("Registration error:", error);

      setMessage(
        error.response?.data?.message ||
          "Registration failed. Please try again."
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-[calc(100vh-100px)] items-center justify-center overflow-hidden bg-[var(--color-page)] px-4 py-10 sm:px-6">

      {/* Background decoration */}
      <div className="pointer-events-none absolute -left-32 top-10 h-72 w-72 rounded-full bg-[var(--color-brand-200)] opacity-30 blur-3xl" />

      <div className="pointer-events-none absolute -bottom-32 -right-20 h-80 w-80 rounded-full bg-[var(--color-brand-100)] opacity-50 blur-3xl" />

      {/* Main registration container */}
      <div className="relative grid w-full max-w-5xl overflow-hidden rounded-2xl border border-[var(--color-border)] bg-white shadow-xl lg:grid-cols-2">

        {/* Left branding section */}
        <div className="relative flex flex-col justify-between overflow-hidden bg-[var(--color-brand-800)] p-8 text-white sm:p-12">

          {/* Decorative circles */}
          <div className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full border border-white/10" />

          <div className="pointer-events-none absolute -bottom-28 -left-20 h-72 w-72 rounded-full border border-white/10" />

          <div className="relative z-10">
            <div className="mb-10 flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/15">
                <Code2 size={25} />
              </div>

              <span className="text-2xl font-bold tracking-tight">
                DevCollab
              </span>
            </div>

            <p className="mb-4 text-sm font-semibold uppercase tracking-[0.2em] text-teal-200">
              Join the Community
            </p>

            <h1 className="max-w-md text-3xl font-bold leading-tight sm:text-4xl">
              Code together.
              <br />
              Grow together.
            </h1>

            <p className="mt-5 max-w-md text-sm leading-7 text-white/75 sm:text-base">
              Create your account and start collaborating with developers,
              sharing ideas, and improving your code through intelligent
              reviews.
            </p>
          </div>

          <div className="relative z-10 mt-12 space-y-5">

            <div className="flex items-center gap-4">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-white/10">
                <Users size={20} />
              </div>

              <div>
                <p className="font-semibold">Build Your Team</p>
                <p className="text-sm text-white/65">
                  Collaborate with developers.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-4">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-white/10">
                <GitPullRequest size={20} />
              </div>

              <div>
                <p className="font-semibold">Improve Your Code</p>
                <p className="text-sm text-white/65">
                  Get feedback and AI-powered insights.
                </p>
              </div>
            </div>

          </div>
        </div>

        {/* Right registration form */}
        <div className="flex items-center justify-center p-6 sm:p-10 lg:p-12">

          <div className="w-full max-w-md">

            <div className="mb-7">
              <p className="mb-2 text-sm font-semibold text-[var(--color-brand-600)]">
                GET STARTED
              </p>

              <h2 className="text-3xl font-bold tracking-tight text-[var(--color-text-primary)]">
                Create your account
              </h2>

              <p className="mt-3 text-sm leading-6 text-[var(--color-text-secondary)]">
                Enter your details to join DevCollab.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">

              {/* Name */}
              <div>
                <label
                  htmlFor="name"
                  className="mb-2 block text-sm font-semibold text-[var(--color-text-primary)]"
                >
                  Full name
                </label>

                <div className="relative">
                  <UserRound
                    size={18}
                    className="absolute left-4 top-1/2 -translate-y-1/2 text-[var(--color-text-secondary)]"
                  />

                  <input
                    id="name"
                    type="text"
                    name="name"
                    placeholder="Enter your full name"
                    value={formData.name}
                    onChange={handleChange}
                    autoComplete="name"
                    className="w-full rounded-xl border border-[var(--color-border)] bg-white py-3 pl-11 pr-4 text-sm text-[var(--color-text-primary)] outline-none transition placeholder:text-gray-400 focus:border-[var(--color-brand-500)] focus:ring-4 focus:ring-[var(--color-brand-100)]"
                    required
                  />
                </div>
              </div>

              {/* Email */}
              <div>
                <label
                  htmlFor="email"
                  className="mb-2 block text-sm font-semibold text-[var(--color-text-primary)]"
                >
                  Email address
                </label>

                <div className="relative">
                  <Mail
                    size={18}
                    className="absolute left-4 top-1/2 -translate-y-1/2 text-[var(--color-text-secondary)]"
                  />

                  <input
                    id="email"
                    type="email"
                    name="email"
                    placeholder="you@example.com"
                    value={formData.email}
                    onChange={handleChange}
                    autoComplete="email"
                    className="w-full rounded-xl border border-[var(--color-border)] bg-white py-3 pl-11 pr-4 text-sm text-[var(--color-text-primary)] outline-none transition placeholder:text-gray-400 focus:border-[var(--color-brand-500)] focus:ring-4 focus:ring-[var(--color-brand-100)]"
                    required
                  />
                </div>
              </div>

              {/* Password */}
              <div>
                <label
                  htmlFor="password"
                  className="mb-2 block text-sm font-semibold text-[var(--color-text-primary)]"
                >
                  Password
                </label>

                <div className="relative">
                  <Lock
                    size={18}
                    className="absolute left-4 top-1/2 -translate-y-1/2 text-[var(--color-text-secondary)]"
                  />

                  <input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    name="password"
                    placeholder="Create a password"
                    value={formData.password}
                    onChange={handleChange}
                    autoComplete="new-password"
                    className="w-full rounded-xl border border-[var(--color-border)] bg-white py-3 pl-11 pr-12 text-sm text-[var(--color-text-primary)] outline-none transition placeholder:text-gray-400 focus:border-[var(--color-brand-500)] focus:ring-4 focus:ring-[var(--color-brand-100)]"
                    required
                  />

                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-4 top-1/2 -translate-y-1/2 text-[var(--color-text-secondary)] hover:text-[var(--color-brand-600)]"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? (
                      <EyeOff size={19} />
                    ) : (
                      <Eye size={19} />
                    )}
                  </button>
                </div>
              </div>

              {/* Confirm password */}
              <div>
                <label
                  htmlFor="confirmPassword"
                  className="mb-2 block text-sm font-semibold text-[var(--color-text-primary)]"
                >
                  Confirm password
                </label>

                <div className="relative">
                  <Lock
                    size={18}
                    className="absolute left-4 top-1/2 -translate-y-1/2 text-[var(--color-text-secondary)]"
                  />

                  <input
                    id="confirmPassword"
                    type={showConfirmPassword ? "text" : "password"}
                    name="confirmPassword"
                    placeholder="Re-enter your password"
                    value={formData.confirmPassword}
                    onChange={handleChange}
                    autoComplete="new-password"
                    className="w-full rounded-xl border border-[var(--color-border)] bg-white py-3 pl-11 pr-12 text-sm text-[var(--color-text-primary)] outline-none transition placeholder:text-gray-400 focus:border-[var(--color-brand-500)] focus:ring-4 focus:ring-[var(--color-brand-100)]"
                    required
                  />

                  <button
                    type="button"
                    onClick={() =>
                      setShowConfirmPassword((prev) => !prev)
                    }
                    className="absolute right-4 top-1/2 -translate-y-1/2 text-[var(--color-text-secondary)] hover:text-[var(--color-brand-600)]"
                    aria-label={
                      showConfirmPassword
                        ? "Hide confirm password"
                        : "Show confirm password"
                    }
                  >
                    {showConfirmPassword ? (
                      <EyeOff size={19} />
                    ) : (
                      <Eye size={19} />
                    )}
                  </button>
                </div>
              </div>

              {/* Response message */}
              {message && (
                <div
                  role="alert"
                  aria-live="polite"
                  className={`rounded-xl border px-4 py-3 text-sm ${
                    success
                      ? "border-green-200 bg-green-50 text-green-700"
                      : "border-red-200 bg-red-50 text-red-700"
                  }`}
                >
                  {message}
                </div>
              )}

              {/* Submit */}
              <button
                type="submit"
                disabled={isLoading || success}
                className="flex w-full items-center justify-center rounded-xl bg-[var(--color-brand-600)] px-4 py-3.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[var(--color-brand-700)] focus:outline-none focus:ring-4 focus:ring-[var(--color-brand-100)] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isLoading
                  ? "Creating account..."
                  : success
                    ? "Account created"
                    : "Create Account"}
              </button>

            </form>

            {/* Login link */}
            <p className="mt-7 text-center text-sm text-[var(--color-text-secondary)]">
              Already have an account?{" "}
              <Link
                to="/login"
                className="font-semibold text-[var(--color-brand-600)] transition hover:text-[var(--color-brand-700)]"
              >
                Sign in
              </Link>
            </p>

            <p className="mt-6 text-center text-xs text-[var(--color-text-secondary)]">
              Start building better software together.
            </p>

          </div>
        </div>
      </div>
    </div>
  );
}

export default Register;