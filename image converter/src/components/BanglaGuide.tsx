const sections = [
  {
    title: 'All Tools · নতুন টুল',
    items: [
      ['All Tools', 'উপরের All Tools থেকে PDF, Office, Excel, QR ও ছবির টুল খুঁজে নিন। Convert & Resize এবং Image to Text আগের জায়গাতেই আছে।'],
      ['Run tool / Download', 'টুল বেছে local file বা text দিন। Run tool চাপলে আপনার ডিভাইসেই কাজ হবে। তারপর ফলাফল Download করুন।'],
      ['PDF ও Office', 'স্ক্যান করা PDF থেকে টেক্সট তুলতে PDF to JPG, তারপর Image to Text ব্যবহার করুন। Office preview আসল layout হুবহু রাখে না। টেবিল ও হিসাবের অঙ্ক মিলিয়ে নিন।'],
    ],
  },

  {
    title: '০ · Image to Text (OCR)',
    items: [
      ['Image to Text', 'Convert & Resize-এর একই workspace-এ Image to Text বেছে নিন। ভাষা ঠিক করে ছবি নির্বাচন করুন। পুরো ছবির লেখা আপনা থেকেই পড়বে।'],
      ['Read screen / Paste a screenshot', 'সমর্থিত ডেস্কটপ ব্রাউজারে Read screen চাপুন, তারপর ট্যাব, উইন্ডো বা স্ক্রিন বেছে নিন। এক ফ্রেম নেওয়ার পর শেয়ার বন্ধ হয়। চাইলে Paste a screenshot ঘরে স্ক্রিনশট পেস্ট করুন।'],
      ['Copy checked ID', 'একটি বাংলা রসিদ হলে বাংলা + English বেছে নিন। শনাক্ত আইডির বড় ছবি দেখে 0/O ও 1/l/I মিলিয়ে তারপর Copy checked ID চাপুন। এটি পেমেন্ট যাচাই করে না।'],
      ['Combine all into editor', 'একসঙ্গে সর্বোচ্চ ৮টি ছবি দিন। ব্রাউজার যে ক্রমে ছবিগুলো দেয়, সেই ক্রমে পড়বে। প্রতিটি ছবির লেখা বদলে Combine all into editor চাপলে সব লেখা একসঙ্গে পাবেন।'],
      ['Reading Assist', 'OCR পুরো ছবি পড়ে। ছোট বা ফিকে লেখা থাকলে Reading Assist দিয়ে পুরো ছবিটা আবার পড়তে দিন। ফল আসল ছবির সঙ্গে মিলিয়ে দেখুন।'],
      ['Copy Text / Download .txt', 'ফলাফলের লেখা বদলাতে পারেন। Copy Text দিয়ে কপি করুন, অথবা .txt হিসেবে নামান।'],
      ['Clean up text', 'OCR-এর লেখা গুছিয়ে আলাদা editable draft দেখায়। Ready AI না থাকলে basic cleanup হয়। অচেনা শব্দ নিজে দেখে ঠিক করুন।'],
    ],
  },
  {
    title: '১ · ছবি যোগ ও Convert',
    items: [
      ['Select Images / Add Files', 'একটা বা একাধিক ছবি বেছে নিন, অথবা Drop Zone-এ টেনে ছেড়ে দিন। ছবি আপনার ব্রাউজারেই প্রসেস হয়, কোথাও আপলোড হয় না।'],
      ['Select Folder / Add Folder', 'পুরো ফোল্ডার থেকে সমর্থিত ছবিগুলো যোগ করুন। এক ব্যাচে সর্বোচ্চ ২০টি ছবি রাখা যায়।'],
      ['Load Sample Batch', 'নিজের ছবি ছাড়াই নমুনা ছবি দিয়ে টুলটি পরীক্ষা করুন।'],
      ['Detected Input → Save as', 'বাঁ দিকে ছবির বর্তমান ফরম্যাট দেখবেন। ডান দিকের Save as থেকে JPG, PNG, WebP, AVIF, HEIC, GIF, ICO, BMP, TIFF বা SVG বেছে নিন।'],
      ['Compression Quality', 'মান কমালে ফাইল ছোট হতে পারে, তবে ছবির সূক্ষ্ম অংশ ঝাপসা হতে পারে। যে ফরম্যাটে মান বদলানো যায়, সেখানেই Slider দেখাবে।'],
      ['ICO Size', 'একটি আইকনের মাপ বেছে নিন, অথবা Multi-Size দিয়ে একই ফাইলে কয়েকটি মাপ রাখুন।'],
    ],
  },
  {
    title: '২ · Resize, Fit Behavior ও ফাইলের মাপ',
    items: [
      ['Original Size', 'ছবির মাপ না বদলে ফরম্যাট পাল্টান। Rotation বা ICO Size আলাদা করে প্রযোজ্য।'],
      ['Batch Size / তালা', 'Width ও Height পিক্সেলে দিন। তালা চালু থাকলে ছবির অনুপাত ধরে একটি বদলালে অন্যটি নিজে থেকে বদলায়। চূড়ান্ত মাপ Fit Behavior-এর ওপর নির্ভর করে।'],
      ['Limit file size too', 'Batch Size-এর সঙ্গে নিজের KB সীমাও দিতে পারেন। যেমন 1600 × 700 ও 2 MB। ঠিক ওই মাপ রাখতে Pad বেছে নিন। সম্ভব না হলে ছোট মাপের ফাইল না দিয়ে টুলটি জানাবে। JPG, PNG, WebP, AVIF ও HEIC-এর স্থির ছবিতে এই সুবিধা আছে।'],
      ['Contain', 'অনুপাত ঠিক রেখে ছবিটি বক্সের ভেতর বসায়। ছবি কাটে না, ফাঁকা বারও যোগ করে না। বর্গাকার ছবি বর্গাকারই থাকে।'],
      ['Cover', 'পুরো বক্স ভরতে প্রয়োজনে মাঝ বরাবর রেখে ছবির ধার কেটে দেয়। ঠিক দেওয়া মাপ চাইলে Do not enlarge smaller images বন্ধ করতে হতে পারে।'],
      ['Pad', 'দেওয়া মাপের ক্যানভাস বানায়, কিন্তু ছবি কাটে না। ফাঁকা অংশ ডিফল্টে সাদা। Transforms & Options থেকে কালো, অন্য রং, বা সমর্থিত ফরম্যাটে Transparent বেছে নিতে পারেন।'],
      ['Stretch', 'Width ও Height আলাদাভাবে বদলায়। তাই ছবি লম্বা বা চ্যাপ্টা দেখাতে পারে। ঠিক দেওয়া মাপ চাইলে Do not enlarge smaller images বন্ধ করুন।'],
      ['Do not enlarge smaller images', 'ছোট ছবিকে বড় হতে দেয় না। Pad-এ ক্যানভাস বড় হতে পারে, কিন্তু ছবিটা বড় হবে না।'],
      ['Percentage (%)', '৫০% দিলে Width এবং Height দুটোই অর্ধেক হয়। ১০০% মানে আগের মাপ।'],
      ['Max Edge', 'ছবির সবচেয়ে লম্বা পাশের মাপ ঠিক করুন। অন্য পাশটি অনুপাত ধরে বদলাবে।'],
      ['Target KB', '২ MB বা ৪ MB (৪,০০০,০০০ bytes) হলো প্রতিটি ছবির আলাদা সীমা, পুরো ZIP-এর নয়। JPG, PNG, WebP, ICO, AVIF ও HEIC-এর স্থির ছবিতে কাজ করে। সীমার মধ্যে আনতে মান, মাপ বা আইকনের সংখ্যা কমতে পারে। সীমার চেয়ে বড় ফাইল ডাউনলোড হবে না।'],
      ['Preset', 'সোশ্যাল পোস্ট, থাম্বনেইল, favicon বা স্ক্রিনের তৈরি মাপ ব্যবহার করুন। ফরম্যাট আলাদাভাবে Save as থেকে বেছে নিন।'],
    ],
  },
  {
    title: '৩ · Transforms & Options',
    items: [
      ['Rotate / Flip', 'Rotate দিয়ে প্রতি ক্লিকে ৯০° ঘোরান। Horizontal Flip বাঁ–ডান উল্টায়, Vertical Flip ওপর–নিচ উল্টায়।'],
      ['Matte / Padding Fill', 'Pad-এর ফাঁকা জায়গার রং বেছে নিন। JPG ও BMP স্বচ্ছতা ধরে রাখতে পারে না, তাই স্বচ্ছ অংশ রং দিয়ে ভরে।'],
      ['Resampling Filter', 'ছবি মসৃণ রাখতে Smooth ব্যবহার করুন। Pixel Art-এর ধারালো পিক্সেল ধরে রাখতে Nearest Neighbor ব্যবহার করুন।'],
      ['Filename Suffix', 'নতুন ফাইলের নামের শেষে লেখা যোগ করুন। _{width}x{height} দিলে চূড়ান্ত মাপ, আর {format} দিলে আউটপুট ফরম্যাট নামের সঙ্গে যুক্ত হবে।'],
    ],
  },
  {
    title: '৪ · ছবির তালিকা, Preview ও Download',
    items: [
      ['All / Ready / Done / Errors', 'অবস্থা অনুযায়ী তালিকা দেখুন, অথবা Filter filenames-এ নাম লিখে খুঁজুন। Filter শুধু তালিকার দৃশ্য বদলায়। Convert All পুরো ব্যাচে কাজ করে।'],
      ['সারির W / H ও তালা', 'প্রতিটি ছবির output Width ও Height সারিতেই দিন। তালা বন্ধ থাকলে ছবির আসল অনুপাত ধরে অন্য মাপটি বদলাবে। তালা খুলে দুটো আলাদা করে দিলে ছবি না টেনে Pad দিয়ে বসানো হয়। PNG বা WebP-তে ফাঁকা অংশ Transparent, JPG বা BMP-তে ডিফল্ট সাদা। Reset inline size দিলে সারির মাপ আবার ব্যাচের সেটিংস অনুসরণ করবে।'],
      ['ফরম্যাটের তালিকা / গিয়ার আইকন', 'একটি ছবির ফরম্যাট বা Resize আলাদা করে ঠিক করুন। Apply to File দিয়ে সেটিং সংরক্ষণ করুন। Use Global Batch Settings দিয়ে আবার পুরো ব্যাচের সেটিংসে ফিরুন।'],
      ['Convert Image / Convert All / Convert', 'একটি ছবির জন্য Convert Image, একাধিক ছবির জন্য Convert All। ছবির সারিতে থাকা Convert শুধু ওই ছবির জন্য কাজ করে।'],
      ['Thumbnail / Compare', 'আসল ছবি ও ফলাফল দেখুন। Side by Side পাশাপাশি দেখায়, Split Slider একই জায়গায় দুই ছবি তুলনা করতে দেয়। GIF বা WebP আবার চালাতে Replay animation চাপুন। কিছু ফরম্যাটে Preview এনকোড করার আগের ছবি দেখায়।'],
      ['Download / Download ZIP', 'সারি থেকে একটি ফাইল নামান, অথবা ব্যাচের সফল ফাইলগুলো ZIP-এ নামান। Remove শুধু ওই ছবিটি সরায়, Clear All পুরো তালিকা খালি করে।'],
    ],
  },
  {
    title: '৫ · Animation, Format Support ও অফলাইন ব্যবহার',
    items: [
      ['GIF ↔ WebP', 'সমর্থিত ব্রাউজারে GIF ও WebP দুই দিকেই অ্যানিমেশন থাকে। একসঙ্গে একটি অ্যানিমেশন নেওয়া যায়। অ্যানিমেশন রেখে এক্সপোর্ট করলে Target KB ব্যবহার করা যায় না। অন্য ফরম্যাটে শুধু প্রথম ফ্রেম সংরক্ষণ হয়।'],
      ['Format Support', 'আপনার ব্রাউজারে কোন ফরম্যাট নেওয়া ও বের করা যায় দেখুন। HEIC ও HEIF নেওয়া যায়, HEIC আউটপুটের এক্সটেনশন .heic। SVG আউটপুট ছবির পিক্সেল রাখে, সম্পাদনাযোগ্য ভেক্টর বানায় না।'],
      ['Offline Guide / Offline ZIP', 'ZIP নামিয়ে Extract করুন। তারপর ভেতরের HTML ফাইলটি ব্রাউজারে খুলুন। ইন্টারনেট ছাড়াও একই টুল ব্যবহার করা যাবে। ফরম্যাট সমর্থন ব্রাউজারের ওপর নির্ভর করে।'],
    ],
  },
];

export function BanglaGuide() {
  return (
    <section aria-labelledby="bangla-guide-title" lang="bn" className="font-bangla mx-auto max-w-3xl rounded-xl border border-slate-200 bg-white">
      <div className="border-b border-slate-200 px-4 py-4 sm:px-6">
        <h1 id="bangla-guide-title" className="text-2xl font-bold text-slate-900">বাংলা গাইড</h1>
        <p className="mt-1 text-sm text-slate-600">কোন বাটন কী কাজ করে, সহজ বাংলায় দেখুন।</p>
      </div>
      <div className="space-y-3 p-4 sm:p-6">
        {sections.map((section, index) => (
          <details key={section.title} open={index === 0} className="rounded-lg border border-slate-200 bg-slate-50">
            <summary className="cursor-pointer rounded-lg px-4 py-3 text-sm font-semibold text-slate-900">{section.title}</summary>
            <dl className="space-y-3 border-t border-slate-200 px-4 py-3 text-sm">
              {section.items.map(([name, description]) => (
                <div key={name}>
                  <dt className="font-semibold text-slate-900" lang="en">{name}</dt>
                  <dd className="mt-0.5 leading-relaxed text-slate-700">{description}</dd>
                </div>
              ))}
            </dl>
          </details>
        ))}
      </div>
    </section>
  );
}
