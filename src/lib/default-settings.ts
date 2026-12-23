import type {
  CreditEntryDTO,
  FacebookContactDTO,
  WeddingSettingsDTO,
} from '../types/wedding';

export const DEFAULT_CREDITS: CreditEntryDTO[] = [
  { id: 'coder', role: 'Coder', names: 'Paul, Studio.' },
  { id: 'planned', role: 'Planned', names: 'Rovelyn, Paul' },
  { id: 'images', role: 'Images', names: 'AI Usage, Paul' },
  { id: 'effects', role: 'Effects', names: 'Paul' },
  {
    id: 'helpers',
    role: 'A Little Help From',
    names: 'Via, Ribert, Roberto Jr., Rovelyn, Kent',
  },
  { id: 'database', role: 'Database', names: 'SupaBase.' },
  { id: 'others', role: 'Others', names: 'Family, Friends & Organizers' },
];

export const DEFAULT_FACEBOOK_CONTACTS: FacebookContactDTO[] = [
  {
    id: 'chen',
    name: 'Chen Subrastas',
    url: 'https://web.facebook.com/ChenSubrastas',
  },
  {
    id: 'aarkkyy',
    name: 'Aarkkyy',
    roleNote: 'Developer',
    url: 'https://web.facebook.com/Aarkkyy',
  },
  {
    id: 'kent',
    name: 'Kent Andrey Porras',
    url: 'https://web.facebook.com/kentandrey.porras.3',
  },
  {
    id: 'via',
    name: 'Via Khem Beltran',
    url: 'https://web.facebook.com/via.khem.beltran.2024',
  },
];

export const DRESS_CODE_SWATCHES = [
  {
    id: 'burgundy-crimson',
    name: 'Burgundy Crimson',
    hex: '#6B0F1A',
    textOnSwatch: '#FFFFFF',
    roleEn: 'Velvet & wine · Suits, gowns & ties',
  },
  {
    id: 'champagne-gold',
    name: 'Champagne Gold',
    hex: '#C49243',
    textOnSwatch: '#FFFFFF',
    roleEn: 'A little shimmer · Jewellery, sashes & ties',
  },
  {
    id: 'rosewater-pink',
    name: 'Rosewater Pink',
    hex: '#F3B6BE',
    textOnSwatch: '#2A080C',
    roleEn: 'Romantic bloom · Florals & entourage',
  },
  {
    id: 'blush-wash',
    name: 'Soft Rosewater',
    hex: '#FCE7E5',
    textOnSwatch: '#2A080C',
    roleEn: 'A softer blush · Shirts & silk layers',
  },
  {
    id: 'pure-white',
    name: 'Crisp Ivory White',
    hex: '#FFFFFF',
    textOnSwatch: '#2A080C',
    roleEn: 'Clean & luminous · Barong, linen & shirts',
  },
] as const;

export const DEFAULT_WEDDING_SETTINGS: Omit<WeddingSettingsDTO, 'updatedAt'> = {
  eyebrowText: 'Together With Their Families',
  partnerNames: 'Rovelyn & Kent',
  eventDate: 'March 8, 2027',
  venueName: 'Candelaria Church',
  venueLocation: 'Cabadbaran City',
  footerVenueLine: 'Candelaria Church · Cabadbaran City',
  invitationQuote:
    '“Two families, one long table, and an evening made of love — we would be honoured to have you beside us as we say ‘I do’.”',
  loginKicker: 'You Are Invited',
  loginHeading: 'Your Seat Is Waiting',
  loginSubtext:
    'Enter the six-digit code from your invitation card, or simply type your first or last name — we’ll take it from there.',
  loginCtaLabel: 'Open My Invitation',
  backgroundColor: '#F4E9DB',
  cardColor: '#EDD8CA',
  accentColor: '#6B0F1A',
  textColor: '#26110E',
  petalColor: '#E5B0B4',
  frontPhotoData: null,
  venuePhotoData: null,
  credits: DEFAULT_CREDITS,
  facebookContacts: DEFAULT_FACEBOOK_CONTACTS,
};

export interface PalettePreset {
  name: string;
  backgroundColor: string;
  cardColor: string;
  accentColor: string;
  textColor: string;
  petalColor: string;
}

export const WEDDING_PALETTE_PRESETS: PalettePreset[] = [
  {
    name: 'Oxblood Velvet, Champagne Gold & Warm Ivory',
    backgroundColor: '#F4E9DB',
    cardColor: '#EDD8CA',
    accentColor: '#6B0F1A',
    textColor: '#26110E',
    petalColor: '#E5B0B4',
  },
  {
    name: 'Champagne & Rose',
    backgroundColor: '#FFFFFF',
    cardColor: '#F7F1E8',
    accentColor: '#8F4F46',
    textColor: '#1C1917',
    petalColor: '#F3D9D4',
  },
  {
    name: 'Botanical Sage',
    backgroundColor: '#FFFFFF',
    cardColor: '#EDF3EC',
    accentColor: '#3F624D',
    textColor: '#18241D',
    petalColor: '#DDE8DC',
  },
  {
    name: 'Amalfi Dusk',
    backgroundColor: '#FFFFFF',
    cardColor: '#F3ECE2',
    accentColor: '#7C5338',
    textColor: '#221C18',
    petalColor: '#F0DFD2',
  },
];
