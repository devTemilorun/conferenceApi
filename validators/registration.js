const { z } = require('zod');
const { GENDERS, AGE_RANGES, MEMBER_TYPES } = require('../config/constants');

function normalizePhone(value) {
  let p = String(value).replace(/[\s\-().]/g, '');
  if (p.startsWith('+234')) p = `0${p.slice(4)}`;
  else if (p.startsWith('234') && p.length === 13) p = `0${p.slice(3)}`;
  return p;
}

const phoneField = z
  .string({ required_error: 'Phone number is required' })
  .trim()
  .transform(normalizePhone)
  .refine((p) => /^\+?\d{10,15}$/.test(p), 'Enter a valid phone number');

const yesNo = z.preprocess(
  (v) => (typeof v === 'string' ? { yes: true, no: false }[v.trim().toLowerCase()] ?? v : v),
  z.boolean({
    required_error: 'Please choose yes or no',
    invalid_type_error: 'Please choose yes or no',
  })
);

const registrationSchema = z.object({
  fullName: z
    .string({ required_error: 'Full name is required' })
    .trim()
    .min(3, 'Please enter your full name')
    .max(100, 'Name is too long'),

  email: z
    .string({ required_error: 'Email is required' })
    .trim()
    .toLowerCase()
    .email('Enter a valid email address')
    .max(120, 'Email is too long'),

  phone: phoneField,

  auxanoCenter: z.string().trim().max(100, 'Name is too long').optional().default(''),

  pastorName: z.string().trim().max(100, 'Name is too long').optional().default(''),

  gender: z.enum(GENDERS, { errorMap: () => ({ message: 'Please select your gender' }) }),

  ageRange: z.enum(AGE_RANGES, { errorMap: () => ({ message: 'Please select your age range' }) }),

  memberType: z.enum(MEMBER_TYPES, {
    errorMap: () => ({ message: 'Please choose church member or first timer' }),
  }),

  password: z
    .string({ required_error: 'Password is required' })
    .min(6, 'Password must be at least 6 characters')
    .max(100, 'Password is too long'),

  needsAccommodation: yesNo,

  website: z.string().max(200).optional(),
});

const registerSchema = registrationSchema.superRefine((data, ctx) => {
  if (data.memberType !== 'member') return;
  if (data.auxanoCenter.length < 2) {
    ctx.addIssue({ code: 'custom', path: ['auxanoCenter'], message: 'Please enter your Auxano center' });
  }
  if (data.pastorName.length < 2) {
    ctx.addIssue({ code: 'custom', path: ['pastorName'], message: "Please enter your pastor's name" });
  }
});

const registrationEditSchema = registrationSchema.omit({ website: true, password: true }).partial();

module.exports = {
  registrationSchema,
  registerSchema,
  registrationEditSchema,
  phoneField,
  normalizePhone,
};