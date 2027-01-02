// Seed the knowledge base via the OSF API
// Usage: node scripts/seed-knowledge.js
// Requires the backend to be running on localhost:4000

const API_BASE = "http://localhost:4000/api";
const data = require("./knowledge-seed-data.json");

async function seed() {
  console.log(`Seeding ${data.length} knowledge entries...\n`);

  let success = 0;
  let failed = 0;

  for (const entry of data) {
    try {
      const res = await fetch(`${API_BASE}/compiler/knowledge`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(entry),
      });

      if (!res.ok) {
        const err = await res.text();
        console.error(`  FAIL [${res.status}] ${entry.title}: ${err.slice(0, 100)}`);
        failed++;
      } else {
        const created = await res.json();
        console.log(`  OK   ${created.id.slice(0, 8)}... ${entry.title}`);
        success++;
      }
    } catch (err) {
      console.error(`  FAIL ${entry.title}: ${err.message}`);
      failed++;
    }
  }

  console.log(`\nDone. ${success} created, ${failed} failed.`);
}

seed().catch(console.error);
