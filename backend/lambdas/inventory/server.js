import app from "./app.js";

const PORT = Number(process.env.PORT || 4002);

app.listen(PORT, () => {
  console.log(
    `Inventory backend running at http://localhost:${PORT}`
  );
});
