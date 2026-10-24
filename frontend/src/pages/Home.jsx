
import { Link } from "react-router-dom";

function Home() {
  return (
    <div className="mx-auto max-w-5xl px-6 py-20">
      <div className="text-center">
        <p className="mb-4 text-sm font-semibold uppercase tracking-widest text-white">
          AI-Powered Development
        </p>

        <h1 className="text-4xl font-bold tracking-tight text-blue-600 sm:text-6xl">
          Welcome to DevCollab
        </h1>

        <p className="mx-auto mt-6 max-w-2xl text-lg leading-8 text-white">
          Review code, collaborate with your team, and identify potential
          issues with AI-powered code analysis — all in one place.
        </p>

        <div className="mt-10 flex flex-wrap justify-center gap-4">
          <Link
            to="/login"
            className="rounded-lg bg-blue-600 px-6 py-3 font-semibold text-white transition hover:bg-blue-700"
          >
            Login
          </Link>

          <Link
            to="/register"
            className="rounded-lg border border-gray-300 bg-white px-6 py-3 font-semibold text-gray-700 transition hover:bg-gray-50"
          >
            Register
          </Link>
        </div>
      </div>
        <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
          <div
            className="absolute left-1/2 top-0 h-72 w-72
    -translate-x-1/2 rounded-full bg-indigo-600/20
    blur-[100px]"
  />

  <div
    className="absolute left-1/3 top-20 h-48 w-48
    rounded-full bg-cyan-400/10 blur-[80px]"
  />
        </div>

      <div className="mt-20 grid gap-6 sm:grid-cols-3">
        <div className="rounded-xl border bg-orange-300 p-6 shadow-sm">
          <h3 className="text-lg font-semibold text-gray-900">
            AI Code Review
          </h3>
          <p className="mt-2 text-sm leading-6 text-gray-600">
            Analyze code and identify potential bugs and improvements.
          </p>
        </div>

        <div className="rounded-xl border bg-green-300 p-6 shadow-sm">
          <h3 className="text-lg font-semibold text-gray-900">
            Team Collaboration
          </h3>
          <p className="mt-2 text-sm leading-6 text-gray-600">
            Organize teams and collaborate on code review tasks.
          </p>
        </div>

        <div className="rounded-xl border bg-red-300   p-6 shadow-sm">
          <h3 className="text-lg font-semibold text-gray-900">
            Review Tracking
          </h3>
          <p className="mt-2 text-sm leading-6 text-gray-600">
            Track review statuses and keep your work organized.
          </p>
        </div>
      </div>
    </div>
  );
}

export default Home;
