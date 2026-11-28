# LokaRaya — Direktori Wisata Terkurasi & Personal Travel Management Workspace

<div align="center">

[![React](https://img.shields.io/badge/React-19.0-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-7.0-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-8.3-646CFF?style=flat-square&logo=vite&logoColor=white)](https://vitejs.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4.3-38BDF8?style=flat-square&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Firebase](https://img.shields.io/badge/Firebase-Firestore_%26_Auth-FFCA28?style=flat-square&logo=firebase&logoColor=black)](https://firebase.google.com/)
[![Google Maps](https://img.shields.io/badge/Google_Maps_Platform-API-4285F4?style=flat-square&logo=googlemaps&logoColor=white)](https://developers.google.com/maps)
[![Gemini AI](https://img.shields.io/badge/Gemini_API-Google_GenAI-8E75B2?style=flat-square&logo=google&logoColor=white)](https://ai.google.dev/)

*Platform manajemen perjalanan dan direktori wisata Indonesia yang menghubungkan katalog terkurasi, peta rute interaktif Google Maps, rekomendasi cerdas Gemini AI, serta Travel Hub lengkap untuk mengelola itinerary harian, checklist persiapan, wishlist, budget keuangan, jurnal berfoto, dan tiket reservasi.*

</div>

---

## 🌟 Fitur Unggulan

### 1. Dashboard Perjalanan (Travel Hub & Personal Workspace)
Transformasi perencanaan liburan menjadi ruang kerja pribadi (*Personal Travel Management Workspace*) yang terisolasi dan tersimpan aman di Firebase Firestore:
* **My Trips (Daftar Perjalanan):** Kelola banyak rencana liburan sekaligus (misal: *Liburan ke Yogyakarta, Bali Summer Trip, Explore Bandung*). Setiap kartu menampilkan foto sampul, destinasi tujuan, titik keberangkatan, tanggal pelaksanaan, durasi hari/malam, jumlah peserta, status trip (*Planning, Upcoming, Ongoing, Completed*), progres persiapan, dan alokasi budget.
* **Manajemen Trip Cepat:** Buat perjalanan baru, edit jadwal dan detail, duplikasi rencana perjalanan, serta hapus dengan konfirmasi aman.
* **Workspace Khusus Tiap Perjalanan:**
  * **Overview:** Pusat dasbor ringkas dengan countdown hari keberangkatan, section **Tentang Perjalanan** (menampilkan status penginapan hotel dari data reservasi atau otomatis berlabel *“Tidak Menginap”* serta titik keberangkatan), **Itinerary Per Hari** ringkas dengan tag destinasi, **Ringkasan Reservasi & Tiket**, status checklist persiapan, serta ringkasan keuangan.
  * **Itinerary Per Hari:** Susun rencana kunjungan hari demi hari (Hari 1, Hari 2, dst.), tambahkan destinasi langsung dari katalog LokaRaya, dan sematkan catatan aktivitas khusus.
  * **Persiapan (Packing & Checklist):** Checklist bawaan terstruktur per kategori (*Dokumen & Identitas, Pakaian & Sandang, Gadget & Elektronik, Personal Essentials, Kesehatan & Obat, Lainnya*) dengan indikator persentase kesiapan otomatis.
  * **Wishlist Destinasi:** Catat tempat incaran atau rekomendasi kuliner yang ingin dikunjungi saat ada waktu luang, lengkap dengan estimasi budget dan catatan prioritas.
  * **Keuangan & Budget Tracker:** Pantau keuangan liburan secara real-time. Catat pengeluaran per kategori (*Transportasi, Penginapan, Makanan & Minuman, Aktivitas & Tiket, Belanja, Lainnya*) dan bandingkan langsung dengan target anggaran.
  * **Jurnal Perjalanan:** Abadikan momen dan cerita harian dengan mood tracker (*Happy, Excited, Relaxed, Tired, Inspired*), tulisan catatan, serta **fitur unggah foto dokumentasi** langsung dari perangkat (dengan kompresi otomatis) atau melalui URL gambar.
  * **Tiket & Reservasi (Bookings):** Catat dan simpan bukti tiket transportasi, voucher hotel/penginapan, dan tiket atraksi lengkap dengan nama provider, kode konfirmasi booking, tanggal, dan biaya.

---

### 2. Eksplorasi & Katalog Wisata Terkurasi
* **Pencarian Multi-Atribut:** Cari destinasi berdasarkan nama tempat, kota, provinsi, deskripsi, atau jenis aktivitas.
* **Filter Cerdas:** Saring berdasarkan **Kategori Wisata** (*Pantai, Pegunungan, Budaya, Kuliner, Keluarga, Petualangan*), **Tier Budget** (*Hemat, Menengah, Eksklusif*), dan **Preferensi Aktivitas**.
* **Lencana "Populer":** Kartu destinasi secara otomatis menyematkan lencana khusus jika nilai rating rata-rata dari ulasan pengunjung melebihi 4.5 bintang.
* **Komparasi Destinasi (Side-by-Side):** Bandingkan hingga 3 destinasi sekaligus dalam tabel komparasi berdampingan untuk menganalisis estimasi biaya harian, rating, opsi aktivitas, dan jam operasional.

---

### 3. Peta Interaktif & Google Maps Platform
* **Tampilan Split-View & Peta Layar Penuh:** Jelajahi sebaran destinasi wisata di seluruh nusantara dengan penanda kustom (*Advanced Markers*).
* **Routes API & Estimasi Navigasi:** Rencanakan rute kunjungan pada *Itinerary*, lengkap dengan perhitungan jarak tempuh dan perkiraan durasi perjalanan untuk 4 moda transportasi (*Mobil, Motor, Jalan Kaki, Angkutan Umum*) serta *geodesic fallback* untuk koneksi antar-pulau.
* **Prakiraan Cuaca 3 Hari:** Pratinjau prakiraan cuaca lokal interaktif (suhu, kelembapan, kecepatan angin, probabilitas hujan, dan saran waktu terbaik berkunjung) pada modal detail setiap destinasi.

---

### 4. Asisten Tips Lokal (Gemini AI Integration)
* Panduan tips lokal cerdas bertenaga **Google Gemini API (`@google/genai`)** melalui *server-side proxy* aman untuk memberikan saran logistik praktis, etika adat istiadat setempat, serta rekomendasi waktu terbaik berkunjung.

---

### 5. Komunitas, Ulasan & Berbagi Sosial
* **Trending Now:** Sorotan destinasi terpopuler yang paling banyak disimpan ke favorit dan ditambahkan ke itinerary oleh komunitas dalam 30 hari terakhir.
* **Ulasan Terverifikasi:** Masuk via Google Auth untuk memberikan ulasan bintang, menyaring berdasarkan tipe perjalanan (*Solo, Pasangan, Keluarga, Rekan Kerja*), dan mengelola ulasan pribadi.
* **Deep Linking & Social Sharing:** Tautan langsung (`?dest=<id>`) dan opsi berbagi instan ke WhatsApp, X/Twitter, Facebook, Telegram, atau salin tautan.

---

### 6. Portal Admin & Manajemen Katalog
* **Autentikasi Terenkripsi:** Dilindungi autentikasi khusus dengan hashing kriptografi `scrypt`, *constant-time comparison*, proteksi *rate-limiting*, dan sesi bertanda tangan HMAC-SHA256.
* **Impor Massal (Sheets / Word / CSV):** Kemudahan menyalin dan menempel tabel data dari Google Sheets, Microsoft Excel, atau Microsoft Word untuk menambahkan puluhan destinasi secara instan.
* **Pencarian Google Places:** Admin dapat mencari lokasi aktual dan koordinat GPS presisi melalui Google Places API untuk ditambahkan ke katalog.
* **Ekspor CSV:** Cadangkan seluruh data katalog destinasi dalam format `.csv` dengan satu klik.

---

## 🛠️ Tumpukan Teknologi (Tech Stack)

| Komponen | Teknologi | Deskripsi |
| :--- | :--- | :--- |
| **Frontend** | React 19, TypeScript, Vite | UI reaktif modern dengan arsitektur SPA yang cepat dan ringan |
| **Styling** | Tailwind CSS v4, Lucide Icons | Desain bersih, responsif, dan konsisten di desktop maupun mobile |
| **Backend** | Node.js, Express.js (`server.ts`) | Server proxy API aman untuk Gemini AI, admin auth, dan Vite dev runner |
| **Database & Auth** | Firebase Firestore & Firebase Auth | Basis data dokumen NoSQL real-time dan autentikasi Google Sign-In |
| **Maps & Lokasi** | `@vis.gl/react-google-maps` | Google Maps JS API, Places API, Routes API, dan Advanced Markers |
| **Kecerdasan Buatan** | `@google/genai` SDK | Server-side prompt generator untuk tips wisata lokal |

---

## 📁 Struktur Direktori Proyek

```
lokaraya/
├── server.ts                  # Server backend Express & proxy endpoint aman
├── firestore.rules            # Keamanan akses data Firestore per user & role
├── firebase-blueprint.json    # Definisi skema dan model subkoleksi data
├── index.html                 # Entry point HTML & optimasi metadata
├── src/
│   ├── App.tsx                # Komponen root aplikasi & navigasi utama
│   ├── types.ts               # Interface TypeScript (Trip, Itinerary, User, dll.)
│   ├── data/
│   │   └── destinations.ts    # Seed data katalog destinasi wisata awal
│   ├── lib/
│   │   ├── firebase.ts        # Inisialisasi Firebase Auth & Firestore client
│   │   └── adminAuth.ts       # Manajemen sesi dan autentikasi admin
│   └── components/
│       ├── Navbar.tsx             # Navigasi atas & status autentikasi
│       ├── TravelHubView.tsx      # Dashboard My Trips & modal manajemen trip
│       ├── TripWorkspace.tsx      # Workspace komprehensif trip personal
│       ├── DestinationCard.tsx    # Kartu destinasi wisata & badge populer
│       ├── DestinationModal.tsx   # Modal detail wisata, cuaca & tips Gemini
│       ├── ComparisonModal.tsx    # Perbandingan berdampingan s/d 3 destinasi
│       ├── InteractiveMap.tsx     # Peta Google Maps & visualisasi rute
│       ├── AdminPortal.tsx        # Portal admin, impor massal & ekspor CSV
│       └── ...
```

---

## 🚀 Panduan Memulai Cepat (Local Setup)

### 1. Prasyarat
Pastikan Anda telah menginstal **Node.js (v18+)** dan **npm** di sistem Anda.

### 2. Kloning Repository
```bash
git clone https://github.com/your-username/lokaraya.git
cd lokaraya
```

### 3. Instalasi Dependensi
```bash
npm install
```

### 4. Konfigurasi Environment Variables
Salin file `.env.example` menjadi `.env`:
```bash
cp .env.example .env
```
Sesuaikan variabel lingkungan yang diperlukan:
```env
# API Key untuk Gemini AI
GEMINI_API_KEY="your_gemini_api_key_here"

# API Key Google Maps Platform (Maps JavaScript, Places, & Routes)
VITE_GOOGLE_MAPS_API_KEY="your_google_maps_api_key_here"

# URL Publik Aplikasi
APP_URL="http://localhost:3000"

# Kredensial Akun Administrator (Opsional, dapat dikonfigurasi via UI portal)
ADMIN_USERNAME="admin"
ADMIN_PASSWORD="your_secure_password"
```

### 5. Menjalankan Server Pengembangan
```bash
npm run dev
```
Buka peramban Anda di `http://localhost:3000`.

---

## 🔒 Keamanan Firestore (`firestore.rules`)

Aplikasi ini menerapkan standar keamanan ketat untuk melindungi integritas data pengguna dan katalog:
* **Isolasi PII & Data Trip Privat:** Seluruh data perjalanan, checklist, wishlist, pengeluaran, jurnal foto, dan bukti reservasi berada di sub-koleksi `/users/{userId}/trips/{tripId}/...` dan hanya dapat dibaca serta ditulis oleh pemilik akun yang terautentikasi (`request.auth.uid == userId`).
* **Proteksi Katalog Destinasi:** Katalog utama pada `/destinations/{destId}` bersifat publik untuk pembacaan (`allow read: if true;`), sedangkan penambahan, pembaruan, dan penghapusan data dibatasi secara eksklusif bagi administrator terverifikasi.
* **Audit Ulasan & Komunitas:** Ulasan pengguna divalidasi sehingga setiap pengguna hanya dapat memodifikasi atau menghapus ulasan milik mereka sendiri (`request.auth.uid == resource.data.userId`).

---

## 📄 Lisensi
Didistribusikan di bawah lisensi resmi [Apache 2.0](./LICENSE).
