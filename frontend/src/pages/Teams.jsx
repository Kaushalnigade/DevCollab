import api from "../services/api";
import { useCallback, useEffect, useState } from "react";

function Teams() {
  const [teams, setTeams] = useState([]);
  const [teamName, setTeamName] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchTeams = useCallback(async () => {
    try {
      const response = await api.get("/teams");

      setTeams(response.data);
    } catch (error) {
      console.error(error);

      setError(
        error.response?.data?.message || "Failed to fetch teams"
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const loadTeams = async () => {
      await fetchTeams();
    };

  loadTeams();
}, []);

  const handleCreateTeam = async (e) => {
  e.preventDefault();

  if (!teamName.trim()) {
    return;
  }

  try {
    const response = await api.post("/teams", {
      name: teamName,
    });

    console.log("Team created:", response.data);

    setTeamName("");

    fetchTeams();
  } catch (error) {
    console.error(error);

    console.error(
      error.response?.data?.message || "Failed to create team"
    );
  }
};

  if (loading) {
    return <p>Loading teams...</p>;
  }

  return (
    <div>
      <h2 className="text-3xl font-bold">
        Teams
      </h2>

      {/* Create Team */}
      <form
        onSubmit={handleCreateTeam}
        className="mt-6 flex gap-3"
      >
        <input
          type="text"
          placeholder="Enter team name"
          value={teamName}
          onChange={(e) => setTeamName(e.target.value)}
          className="rounded border px-4 py-2"
        />

        <button
          type="submit"
          className="rounded bg-black px-4 py-2 text-white"
        >
          Create Team
        </button>
      </form>

      {error && (
        <p className="mt-3 text-red-600">
          {error}
        </p>
      )}

      {/* Teams List */}
      {teams.length === 0 ? (
        <p className="mt-6 text-gray-600">
          No teams found.
        </p>
      ) : (
        <div className="mt-6 space-y-4">
          {teams.map((team) => (
            <div
              key={team._id}
              className="rounded-lg border p-4"
            >
              <h3 className="text-xl font-semibold">
                {team.name}
              </h3>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default Teams;