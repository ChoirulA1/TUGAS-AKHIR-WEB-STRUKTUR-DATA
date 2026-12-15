# Gunakan Node.js LTS berbasis Debian agar kompatibel penuh dengan better-sqlite3
FROM node:22-slim

# Pasang toolchain build sementara jika better-sqlite3 perlu dikompilasi di arsitektur tertentu
RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*

# Direktori kerja di dalam container
WORKDIR /app

# Salin manifes dependensi terlebih dahulu agar cache layer Docker optimal
COPY package*.json ./

# Instal seluruh dependensi produksi
RUN npm ci --omit=dev

# Salin seluruh kode sumber aplikasi
COPY . .

# Siapkan folder penyimpanan database SQLite yang persisten
RUN mkdir -p /app/data

# Konfigurasi bawaan container
ENV NODE_ENV=production
ENV PORT=3132
ENV DB_PATH=/app/data/sarana.db

# Port aplikasi web Express
EXPOSE 3132

# Jalankan server
CMD ["node", "server.js"]
