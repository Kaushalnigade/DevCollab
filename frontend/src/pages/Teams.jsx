import { useEffect, useState } from "react";
import api from "../services/api";

function Teams() {
  const [teams, setTeams] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const fetchTeams = async () => {
      try {
        const response = await api.get("/teams");

        console.log(response.data);

        setTeams(response.data);
      } catch (error) {
        console.error(error);

        setError(
          error.response?.data?.message || "Failed to fetch teams"
        );
      } finally {
        setLoading(false);
      }
    };

    fetchTeams();
  }, []);

  if (loading) {
    return <p>Loading teams...</p>;
  }

  if (error) {
    return <p>{error}</p>;
  }

  return (
    <div>
      <h2 className="text-3xl font-bold">Teams</h2>

      {teams.length === 0 ? (
        <p className="mt-4 text-gray-600">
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