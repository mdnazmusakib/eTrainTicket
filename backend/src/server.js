const app = require('./app');

// WHY read PORT from the environment: hosting services choose the port for us.
// Number() is needed because environment values are always text.
const PORT = Number(process.env.PORT) || 3000;

app.listen(PORT, (error) => {
  // WHY this check: Express 5 also calls this function when listening FAILS
  // (for example, the port is already in use). Without it we would log a false success.
  if (error) {
    throw error;
  }

  console.log(`Server is running at http://localhost:${PORT}`);
});
