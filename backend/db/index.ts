import { Pool } from "pg";
import dotenv from "dotenv";

dotenv.config();

const pool = new Pool({
	connectionString: process.env.PGURI,
	ssl: process.env.PGSSLMODE === "disable" ? false : { rejectUnauthorized: false },
});

export const query = (text: string, params?: any[]) => {
  return pool.query(text, params)
}