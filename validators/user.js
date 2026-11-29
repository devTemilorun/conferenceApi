const { z } = require('zod');
const { COMPLAINT_STATUS, TESTIMONY_STATUS } = require('../config/constants');
const { registrationSchema, phoneField } = require('./registration');

const loginSchema = z.object({
  phone: phoneField,
  password: z
    .string({ required_error: 'Password is required' })
    .min(1, 'Password is required')
    .max(100, 'Password is too long'),
});

const complaintSchema = z.object({
  subject: z.string({ required_error: 'Subject is required' }).trim().min(3, 'Subject is too short').max(120, 'Subject is too long'),
  message: z
    .string({ required_error: 'Message is required' })
    .trim()
    .min(10, 'Please explain a little more (at least 10 characters)')
    .max(2000, 'Message is too long (2000 characters maximum)'),
});

const testimonySchema = z.object({
  title: z.string({ required_error: 'Title is required' }).trim().min(3, 'Title is too short').max(120, 'Title is too long'),
  message: z
    .string({ required_error: 'Testimony is required' })
    .trim()
    .min(10, 'Please write a little more (at least 10 characters)')
    .max(3000, 'Testimony is too long (3000 characters maximum)'),
});

const profileSchema = registrationSchema
  .pick({ fullName: true, email: true, auxanoCenter: true, pastorName: true })
  .partial();

const passwordChangeSchema = z.object({
  currentPassword: z.string({ required_error: 'Current password is required' }).min(1, 'Current password is required').max(100),
  newPassword: z
    .string({ required_error: 'New password is required' })
    .min(6, 'Password must be at least 6 characters')
    .max(100, 'Password is too long'),
});

const complaintReviewSchema = z
  .object({
    status: z.enum(COMPLAINT_STATUS).optional(),
    reply: z.string().trim().min(1, 'Reply cannot be empty').max(2000, 'Reply is too long').optional(),
  })
  .refine((d) => d.status !== undefined || d.reply !== undefined, { message: 'Nothing to update' });

const testimonyReviewSchema = z.object({
  status: z.enum(TESTIMONY_STATUS, { errorMap: () => ({ message: 'Invalid status' }) }),
});

module.exports = {
  loginSchema,
  complaintSchema,
  testimonySchema,
  profileSchema,
  passwordChangeSchema,
  complaintReviewSchema,
  testimonyReviewSchema,
};
