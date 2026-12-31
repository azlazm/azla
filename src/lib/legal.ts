// The privacy policy, in English and Indonesian; other languages show the English text.
// Keep it true: when AZLA starts collecting something or adds a provider, say so here.
export const PRIVACY_UPDATED = "2026-12-31";

type Section = { title: string; items: string[] };
export type Policy = { title: string; updated: string; intro: string; sections: Section[]; contact: string };

export const privacy: Record<"en" | "id", Policy> = {
  en: {
    title: "Privacy Policy",
    updated: "Last updated",
    intro: "AZLA is a video meeting service at azlazm.my.id. This page explains what it keeps, why, and who processes it.",
    sections: [
      { title: "What we collect", items: [
        "Account: your name, e-mail address and, if you add one, a profile photo. Passwords are stored only in hashed form by our sign-in provider.",
        "Google sign-in: if you choose it, Google gives us your name, e-mail address, whether it is verified, and your profile picture address. We do not receive your Google password and do not ask for access to your mail, contacts or files.",
        "Meetings: titles, codes, schedules, who joined and when, chat messages, polls, reactions and whiteboard drawings.",
        "What you send us: reports, appeals and their attachments, and payment proof images for Premium.",
        "Security records: sign-in and administrator activity, including IP addresses, to stop abuse.",
      ] },
      { title: "How we use it", items: [
        "To run meetings and your account, to apply limits and Premium, to protect the service and to answer you.",
        "We do not sell your data and we do not show advertising.",
      ] },
      { title: "Who processes it", items: [
        "Supabase (accounts and database), Vercel (hosting), LiveKit and, as a backup, Digital Samba (audio and video), Cloudflare Turnstile (anti-bot check), Google (sign-in) and our e-mail delivery provider.",
        "These services may process data outside your country.",
        "Live captions use your browser's speech recognition, which may send audio to the maker of your browser.",
      ] },
      { title: "Security", items: [
        "Audio and video are encrypted in transit. This is not end-to-end encryption.",
        "Database rules limit each account to what it may see. No system is perfectly secure.",
      ] },
      { title: "Keeping and removing data", items: [
        "Data is kept while your account exists or while needed for security and payment records.",
        "In your browser we keep sign-in cookies and settings such as language and theme.",
        "You can ask us to show, correct or delete your account data.",
      ] },
    ],
    contact: "Questions or requests",
  },
  id: {
    title: "Kebijakan Privasi",
    updated: "Terakhir diperbarui",
    intro: "AZLA adalah layanan rapat video di azlazm.my.id. Halaman ini menjelaskan data apa yang disimpan, untuk apa, dan siapa yang memprosesnya.",
    sections: [
      { title: "Data yang kami kumpulkan", items: [
        "Akun: nama, alamat email, dan foto profil jika kamu menambahkannya. Kata sandi hanya disimpan dalam bentuk hash oleh penyedia login kami.",
        "Login Google: jika kamu memilihnya, Google memberi kami nama, alamat email, status verifikasinya, dan alamat foto profil. Kami tidak menerima kata sandi Google-mu dan tidak meminta akses ke email, kontak, atau berkasmu.",
        "Rapat: judul, kode, jadwal, siapa yang bergabung dan kapan, pesan obrolan, jajak pendapat, reaksi, dan coretan papan tulis.",
        "Yang kamu kirim: laporan, banding beserta lampirannya, dan gambar bukti pembayaran Premium.",
        "Catatan keamanan: aktivitas masuk dan aktivitas admin, termasuk alamat IP, untuk mencegah penyalahgunaan.",
      ] },
      { title: "Penggunaan data", items: [
        "Untuk menjalankan rapat dan akunmu, menerapkan batas dan Premium, melindungi layanan, dan menjawabmu.",
        "Kami tidak menjual datamu dan tidak menampilkan iklan.",
      ] },
      { title: "Pihak yang memproses", items: [
        "Supabase (akun dan database), Vercel (hosting), LiveKit serta Digital Samba sebagai cadangan (audio dan video), Cloudflare Turnstile (pemeriksaan anti-bot), Google (login), dan penyedia pengiriman email kami.",
        "Layanan tersebut dapat memproses data di luar negaramu.",
        "Teks otomatis memakai pengenalan suara peramban, yang dapat mengirim audio ke pembuat peramban.",
      ] },
      { title: "Keamanan", items: [
        "Audio dan video dienkripsi saat dikirim. Ini bukan enkripsi ujung-ke-ujung.",
        "Aturan database membatasi setiap akun pada data yang boleh dilihatnya. Tidak ada sistem yang aman sepenuhnya.",
      ] },
      { title: "Penyimpanan dan penghapusan", items: [
        "Data disimpan selama akunmu ada atau selama diperlukan untuk keamanan dan catatan pembayaran.",
        "Di peramban, kami menyimpan cookie login dan pengaturan seperti bahasa dan tema.",
        "Kamu dapat meminta kami menampilkan, memperbaiki, atau menghapus data akunmu.",
      ] },
    ],
    contact: "Pertanyaan atau permintaan",
  },
};
