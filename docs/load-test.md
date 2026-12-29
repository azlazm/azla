# Load testing

No participant number is confirmed until this has been run.

This uses the LiveKit CLI (`lk`) and counts against your LiveKit plan's minutes and bandwidth, so start small.

```bash
export LIVEKIT_URL=wss://your-project.livekit.cloud
export LIVEKIT_API_KEY=...
export LIVEKIT_API_SECRET=...
lk load-test --room loadtest --video-publishers 3 --subscribers 10 --duration 1m
```

Raise `--subscribers` step by step and note packet loss and bitrate in the report.
It tests the media server only, not the AZLA pages or the database.
Also try a real class rehearsal and watch the Vercel and Supabase usage pages.
