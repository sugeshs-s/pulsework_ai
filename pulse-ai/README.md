# PulseWorks AI

## Local development with MongoDB

1. Start your local MongoDB server.
2. Copy `.env.example` to `.env` and replace `JWT_SECRET` with a private random value of at least 32 characters. The default MongoDB URI uses `mongodb://127.0.0.1:27017/pulseworks`.
3. Add your Cloudinary cloud name, API key, and API secret to `.env`. Find these in your Cloudinary Console dashboard. Keep the API secret private; it is only read by the server.
4. Add `GEMINI-API-KEY` and `GEMINI-MODEL` to `.env` to enable Gemini task drafting. Keep the API key private; it is only read by the server.
5. Install dependencies with `npm install`.
6. Run `npm run dev`. This starts both the MongoDB API and the website; open the URL printed by Vite.

After signing in or registering, users land on their dashboard, where they can see their saved tasks and create new ones. The task form can use Gemini to draft a title and description from an idea; the draft can be edited before saving. Registration accepts an optional JPEG, PNG, or WEBP profile photo up to 5 MB. Task creation accepts up to five JPEG, PNG, or WEBP images, each up to 5 MB. The server uploads profile and task images to Cloudinary and stores their secure URLs and Cloudinary public IDs with the related records in MongoDB. Task images appear with their task on the dashboard. Passwords are stored as bcrypt hashes. Tasks are linked to the account that created them; task creation requires signing in.
