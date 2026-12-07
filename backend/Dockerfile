FROM denoland/deno:2.1.4
WORKDIR /app
COPY supabase/functions ./supabase/functions
COPY backend ./backend
RUN deno cache --node-modules-dir=auto backend/main.ts
USER deno
EXPOSE 10000
CMD ["run", "--allow-net", "--allow-env", "--allow-read", "--node-modules-dir=auto", "backend/main.ts"]
