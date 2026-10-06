import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import api from "../services/api";

function TeamDetails() {
  const { teamId } = useParams();

  const [team, setTeam] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [memberEmail, setMemberEmail] = useState("");

  const handleAddMember = async (e) => {
  e.preventDefault();

  if (!memberEmail.trim()) {
    return;
  }


  try {
    const response = await api.post(
      `/teams/${teamId}/members`,
      {
        email: memberEmail.trim(),
      }
    );

    console.log("Member added:", response.data);

    setMemberEmail("");

    // Fetch updated team details
    const updatedTeam = await api.get(`/teams/${teamId}`);

    setTeam(updatedTeam.data);
  } catch (error) {
    console.error(error);

    setError(
      error.response?.data?.message ||
        "Failed to add member"
    );
  }
};

  const handleRemoveMember = async (memberId) => {
  try {
    const response = await api.delete(
      `/teams/${teamId}/members/${memberId}`
    );

    console.log("Member removed:", response.data);

    const updatedTeam = await api.get(`/teams/${teamId}`);

    setTeam(updatedTeam.data);
  } catch (error) {
    console.error(error);

    setError(
      error.response?.data?.message ||
        "Failed to remove member"
    );
  }
};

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

    {/* Creator */}
    <div className="mt-6">
      <h3 className="text-lg font-semibold">
        Created By
      </h3>

      <p className="mt-1 text-gray-700">
        {team.createdBy.name}
      </p>

      <p className="text-gray-500">
        {team.createdBy.email}
      </p>
    </div>

    {/* Members */}
    <div className="mt-6">
      <h3 className="text-lg font-semibold">
        Members ({team.members.length})
      </h3>

      <div className="mt-3 space-y-3">
        {team.members.map((member) => (
  <div
    key={member._id}
    className="flex items-center justify-between rounded-lg border p-3"
  >
    <div>
      <p className="font-medium">
        {member.name}
      </p>

      <p className="text-sm text-gray-500">
        {member.email}
      </p>
    </div>

    {member._id !== team.createdBy._id && (
      <button
  type="button"
  onClick={() => handleRemoveMember(member._id)}
  className="rounded bg-red-600 px-3 py-1 text-sm text-white"
>
  Remove
</button>
    )}
  </div>
))}
      </div>
    </div>
    {/* Add Member */}
        <div className="mt-8">
        <h3 className="text-lg font-semibold">
            Add Member
    </h3>

        <form
  onSubmit={handleAddMember}
  className="mt-3 flex gap-3"
>
        <input
        type="email"
        placeholder="Enter member email"
        value={memberEmail}
        onChange={(e) => setMemberEmail(e.target.value)}
        className="rounded border px-4 py-2"
        />

        <button
            type="submit"
            className="rounded bg-black px-4 py-2 text-white"
        >
        Add Member
        </button>
    </form>
    </div>
  </div>
);
}

export default TeamDetails;