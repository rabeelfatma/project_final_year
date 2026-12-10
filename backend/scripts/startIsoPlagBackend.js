/**
 * Start backend against isolated Mongo DB only (never quickcheck_rabeel_demo).
 */
require("dotenv").config({ path: require("path").join(__dirname, "..", ".env") });

const ISO_DB = "quickcheck_hub_sapling_plag_iso";
const PROD_DB = "quickcheck_rabeel_demo";
const raw = String(process.env.MONGO_URI || "").trim();
if (!raw) {
  console.error("MONGO_URI missing");
  process.exit(1);
}
const uri = raw.replace(/\/([^/?]+)(\?.*)?$/, (_m, _db, query) => `/${ISO_DB}${query || ""}`);
const name = (uri.match(/\/([^/?]+)(\?|$)/) || [])[1] || "";
if (name !== ISO_DB || name === PROD_DB) {
  console.error(JSON.stringify({ event: "iso_backend_refuse", dbName: name }));
  process.exit(1);
}
process.env.MONGO_URI = uri;
process.env.APP_RUNTIME_MODE = "full";
console.log(JSON.stringify({ event: "iso_backend_start", dbName: ISO_DB, port: process.env.PORT || 5000 }));
require("../dev-start.js");
