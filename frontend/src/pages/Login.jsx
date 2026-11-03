import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Eye, EyeOff, Code2, Users, GitPullRequest } from "lucide-react";

import api from "../services/api";
import { useAuth } from "../hooks/useAuth";

function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();

  // Stores login form values
  const [formData, setFormData] = useState({
    email: "",
    password: "",
  });

  // UI states
  const [message, setMessage] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  // Handles input changes
  const handleChange = (e) => {
    const { name, value } = e.target;

    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));

    // Clear previous error while typing
    if (message) {
      setMessage("");
    }
  };

  // Handles login form submission
  const handleSubmit = async (e) => {
    e.preventDefault();

    setMessage("");
    setIsLoading(true);

    try {
      const response = await api.post("/auth/login", formData);

      // Store JWT using AuthContext
      login(response.data.token);

      // Redirect to dashboard
      navigate("/dashboard");
    } catch (error) {
      console.error("Login error:", error);

      setMessage(
        error.response?.data?.message || "Login failed. Please try again."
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

      {/* Main authentication container */}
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
              AI-Powered Development
            </p>

            <h1 className="max-w-md text-3xl font-bold leading-tight sm:text-4xl">
              Build better code.
              <br />
              Together.
            </h1>

            <p className="mt-5 max-w-md text-sm leading-7 text-white/75 sm:text-base">
              Collaborate with developers, review code, and improve your
              development workflow with AI-powered insights.
            </p>
          </div>

          <div className="relative z-10 mt-12 space-y-5">

            <div className="flex items-center gap-4">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-white/10">
                <Users size={20} />
              </div>

              <div>
                <p className="font-semibold">Team Collaboration</p>
                <p className="text-sm text-white/65">
                  Work together on development projects.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-4">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-white/10">
                <GitPullRequest size={20} />
              </div>

              <div>
                <p className="font-semibold">Smart Code Reviews</p>
                <p className="text-sm text-white/65">
                  Get meaningful feedback on your code.
                </p>
              </div>
            </div>

          </div>
        </div>

        {/* Right login form section */}
        <div className="flex items-center justify-center p-6 sm:p-10 lg:p-12">

          <div className="w-full max-w-md">

            <div className="mb-8">
              <p className="mb-2 text-sm font-semibold text-[var(--color-brand-600)]">
                WELCOME BACK
              </p>

              <h2 className="text-3xl font-bold tracking-tight text-[var(--color-text-primary)]">
                Sign in to DevCollab
              </h2>

              <p className="mt-3 text-sm leading-6 text-[var(--color-text-secondary)]">
                Enter your credentials to access your account and continue
                collaborating.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5">

              {/* Email field */}
              <div>
                <label
                  htmlFor="email"
                  className="mb-2 block text-sm font-semibold text-[var(--color-text-primary)]"
                >
                  Email address
                </label>

                <input
                  id="email"
                  type="email"
                  name="email"
                  placeholder="you@example.com"
                  value={formData.email}
                  onChange={handleChange}
                  autoComplete="email"
                  className="w-full rounded-xl border border-[var(--color-border)] bg-white px-4 py-3 text-sm text-[var(--color-text-primary)] outline-none transition placeholder:text-gray-400 focus:border-[var(--color-brand-500)] focus:ring-4 focus:ring-[var(--color-brand-100)]"
                  required
                />
              </div>

              {/* Password field */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <label
                    htmlFor="password"
                    className="block text-sm font-semibold text-[var(--color-text-primary)]"
                  >
                    Password
                  </label>
                </div>

                <div className="relative">
                  <input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    name="password"
                    placeholder="Enter your password"
                    value={formData.password}
                    onChange={handleChange}
                    autoComplete="current-password"
                    className="w-full rounded-xl border border-[var(--color-border)] bg-white px-4 py-3 pr-12 text-sm text-[var(--color-text-primary)] outline-none transition placeholder:text-gray-400 focus:border-[var(--color-brand-500)] focus:ring-4 focus:ring-[var(--color-brand-100)]"
                    required
                  />

                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-4 top-1/2 -translate-y-1/2 text-[var(--color-text-secondary)] transition hover:text-[var(--color-brand-600)]"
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

              {/* Backend error message */}
              {message && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
                >
                  {message}
                </div>
              )}

              {/* Submit button */}
              <button
                type="submit"
                disabled={isLoading}
                className="flex w-full items-center justify-center rounded-xl bg-[var(--color-brand-600)] px-4 py-3.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[var(--color-brand-700)] focus:outline-none focus:ring-4 focus:ring-[var(--color-brand-100)] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isLoading ? "Signing in..." : "Sign In"}
              </button>

            </form>

            {/* Registration link */}
            <p className="mt-8 text-center text-sm text-[var(--color-text-secondary)]">
              Don't have an account?{" "}
              <Link
                to="/register"
                className="font-semibold text-[var(--color-brand-600)] transition hover:text-[var(--color-brand-700)]"
              >
                Create an account
              </Link>
            </p>

            <p className="mt-8 text-center text-xs text-[var(--color-text-secondary)]">
              Securely access your developer workspace.
            </p>

          </div>
        </div>
      </div>
    </div>
  );
}

export default Login;