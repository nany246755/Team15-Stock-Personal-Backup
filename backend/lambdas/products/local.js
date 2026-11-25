import app from "./app.js";

const PORT = process.env.PORT || 3001;

app.listen(PORT, () => {
  console.log(
    `Team 15 Products backend running at http://localhost:${PORT}`
  );
});