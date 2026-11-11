import api from "../services/api"; // Uses base URL http://localhost:5000/api

const runAiReview = async (fileId, reviewId) => {
  try {
    // Matches existing route: /files/:fileId/reviews/:reviewId
    const response = await api.post(`/ai/files/${fileId}/reviews/${reviewId}`);
    
    console.log("AI Review Response:", response.data);
    return response.data;
  } catch (error) {
    console.error("AI Review execution failed:", error);
    throw error;
  }
};