
import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import api from "../services/api";

function ReviewDetails() {
  const { reviewId } = useParams();

  const [review, setReview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const fetchReview = async () => {
      try {
        const response = await api.get(`/reviews/${reviewId}`);
        setReview(response.data);
      } catch (error) {
        console.error("Failed to fetch review:", error);
        setError(
          error.response?.data?.message ||
            "Failed to load review details"
        );
      } finally {
        setLoading(false);
      }
    };

    fetchReview();
  }, [reviewId]);

  if (loading) {
    return <p>Loading review details...</p>;
  }

  if (error) {
    return <p className="text-red-600">{error}</p>;
  }

  if (!review) {
    return <p>Review not found.</p>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-3xl font-bold">{review.title}</h2>
        <p className="mt-2 text-gray-600">
          {review.description || "No description provided."}
        </p>
      </div>

      
<div className="rounded-xl border bg-white p-5 shadow-sm">
  <div className="flex flex-wrap items-center justify-between gap-3">
    <h3 className="text-lg font-semibold">Review Status</h3>

    <span
      className={`rounded-full px-3 py-1 text-sm font-medium ${
        review.status === "Approved"
          ? "bg-green-100 text-green-700"
          : review.status === "Changes Requested"
          ? "bg-orange-100 text-orange-700"
          : "bg-blue-100 text-blue-700"
      }`}
    >
      {review.status}
    </span>
  </div>

  <div className="mt-5 grid gap-4 sm:grid-cols-2">
    <div className="rounded-lg bg-gray-50 p-4">
      <p className="text-sm text-gray-500">Review ID</p>
      <p className="mt-1 break-all font-mono text-sm text-gray-800">
        {review._id}
      </p>
    </div>

    <div className="rounded-lg bg-gray-50 p-4">
      <p className="text-sm text-gray-500">Created By</p>
      <p className="mt-1 font-medium text-gray-800">
        {review.createdBy?.name || "Unknown"}
      </p>
    </div>
  </div>
</div>

    </div>
  );
}

export default ReviewDetails;
