import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import api from "../services/api";

function TeamDetails() {
  const { teamId } = useParams();

  const [team, setTeam] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const fetchTeam = async () => {
      try {
        const response = await api.get(`/teams/${teamId}`);

        console.log("Team details:", response.data);

        setTeam(response.data);
      } catch (error) {
        console.error(error);

        setError(
          error.response?.data?.message ||
            "Failed to fetch team details"
        );
      } finally {
        setLoading(false);
      }
    };

    fetchTeam();
  }, [teamId]);

  if (loading) {
    return <p>Loading team...</p>;
  }

  if (error) {
    return <p className="text-red-600">{error}</p>;
  }

  return (
    <div>
      <h2 className="text-3xl font-bold">
        {team.name}
      </h2>

      <p className="mt-2 text-gray-600">
        Team ID: {team._id}
      </p>

      <p className="mt-2 text-gray-600">
        Members: {team.members.length}
      </p>
    </div>
  );
}

export default TeamDetails;