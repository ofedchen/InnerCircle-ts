import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import authRoutes from "./routes/auth.js";
import categoryRoutes from "./routes/category.js";
import circleRoutes from "./routes/circle.js";
import postRoutes from "./routes/post.js";
import userCircleRoutes from "./routes/userCircle.js";
import userRoutes from "./routes/users.js";
import commentRoutes from "./routes/comment.js";

dotenv.config();

const app = express();
const port = process.env.PORT || 3002;

app.use(cors({ origin: process.env.CORS_ORIGIN || "*" }));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.get("/", (req, res) => {
  res.json({ message: "Inner Circle API is running!" });
});

app.use("/api", authRoutes);
app.use("/api/categories", categoryRoutes);
app.use("/api/circles", circleRoutes);
app.use("/api/posts", postRoutes);
app.use("/api/user-circles", userCircleRoutes);
app.use("/api/users", userRoutes);
app.use("/api/comments", commentRoutes);

app.listen(port, () => {
  console.log(`Inner Circle API listening on port ${port}`);
});
