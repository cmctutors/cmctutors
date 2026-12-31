import heroCampusImg from '../assets/images/cmc_hero_campus_1798457828866.jpg';
import tutorMale1Img from '../assets/images/tutor_portrait_male_1_1798457830045.jpg';
import tutorFemale1Img from '../assets/images/tutor_portrait_female_1_1798457831321.jpg';
import tutorMale2Img from '../assets/images/tutor_portrait_male_2_1798457829501.jpg';
import tutorFemale2Img from '../assets/images/tutor_portrait_female_2_1798457832089.jpg';

export const HERO_CAMPUS_IMAGE = heroCampusImg;

export const GENERATED_AVATARS = [
  {
    id: 'male-1',
    gender: 'male' as const,
    labelBn: 'পোর্ট্রেট ১ (ছাত্র)',
    labelEn: 'Portrait 1 (Male)',
    url: tutorMale1Img,
  },
  {
    id: 'female-1',
    gender: 'female' as const,
    labelBn: 'পোর্ট্রেট ২ (ছাত্রী)',
    labelEn: 'Portrait 2 (Female)',
    url: tutorFemale1Img,
  },
  {
    id: 'male-2',
    gender: 'male' as const,
    labelBn: 'পোর্ট্রেট ৩ (ছাত্র)',
    labelEn: 'Portrait 3 (Male)',
    url: tutorMale2Img,
  },
  {
    id: 'female-2',
    gender: 'female' as const,
    labelBn: 'পোর্ট্রেট ৪ (ছাত্রী)',
    labelEn: 'Portrait 4 (Female)',
    url: tutorFemale2Img,
  },
];

export const CMC_YEARS = [
  { value: '1st Year', bn: '১ম বর্ষ', en: '1st Year' },
  { value: '2nd Year', bn: '২য় বর্ষ', en: '2nd Year' },
  { value: '3rd Year', bn: '৩য় বর্ষ', en: '3rd Year' },
  { value: '4th Year', bn: '৪র্থ বর্ষ', en: '4th Year' },
  { value: '5th Year', bn: '৫ম বর্ষ', en: '5th Year' },
  { value: 'Intern Doctor', bn: 'ইন্টার্ন ডাক্তার', en: 'Intern Doctor' },
];

export const CMC_COURSES = [
  { value: 'MBBS', bn: 'MBBS', en: 'MBBS' },
  { value: 'BDS', bn: 'BDS (ডেন্টাল)', en: 'BDS (Dental)' },
];

export const CMC_SESSIONS = [
  '2025-26',
  '2024-25',
  '2023-24',
  '2022-23',
  '2021-22',
  '2020-21',
  '2019-20',
  '2018-19',
  '2017-18',
  '2016-17',
] as const;

export const SUBJECT_OPTIONS = [
  'Biology',
  'Physics',
  'Chemistry',
  'Higher Math',
  'General Math',
  'English',
  'ICT',
  'Bangla',
  'Medical Admission Prep',
  'O/A Level Science',
];

export const CHATTOGRAM_AREAS = [
  'Panchlaish',
  'Chawkbazar',
  'GEC Circle',
  'Nasirabad',
  'Khulshi',
  'Agrabad',
  'Halishahar',
  'Probortok Circle',
  'Sugandha R/A',
  'Jamal Khan',
  'Katalganj',
  'Lalkhan Bazar',
  'Mehedibag',
  'Muradpur',
];

export const STUDENT_CLASSES = [
  'Class 6',
  'Class 7',
  'Class 8',
  'Class 9 (SSC)',
  'Class 10 (SSC)',
  'HSC 1st Year',
  'HSC 2nd Year',
  'O Level',
  'A Level',
  'Medical Admission',
];

export const CURRICULUMS = [
  'Bangla Version',
  'English Version',
  'English Medium (Cambridge)',
  'English Medium (Edexcel)',
  'Admission Batch',
];

export const DURATION_OPTIONS = ['1 Hour', '1.2 Hours', '1.5 Hours', '2 Hours'] as const;

export const QUICK_START_TIMES = [
  '16:00',
  '17:00',
  '17:30',
  '18:00',
  '18:30',
  '19:00',
  '19:30',
  '20:00',
] as const;

export const PRESET_TUITION_NOTES = [
  'Experienced tutor should apply',
  'Monthly payment on time',
  'Regular & punctual tutor required',
  'HSC / Board exam focused prep',
  'Concept clearing & weekly tests',
  'Urgent requirement — start soon',
  'Strong academic background preferred',
  'Friendly & patient teaching style',
] as const;

export const DEFAULT_SITE_CATALOG = {
  sessions: [...CMC_SESSIONS],
  areas: [...CHATTOGRAM_AREAS],
  subjects: [...SUBJECT_OPTIONS],
  studentClasses: [...STUDENT_CLASSES],
  curriculums: [...CURRICULUMS],
};

export function cleanCatalogList(items: unknown, fallback: string[]): string[] {
  if (!Array.isArray(items)) return [...fallback];
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const item of items) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim().slice(0, 60);
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push(trimmed);
    if (cleaned.length >= 60) break;
  }
  return cleaned.length > 0 ? cleaned : [...fallback];
}

