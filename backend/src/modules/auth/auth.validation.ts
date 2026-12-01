import { z } from 'zod';

export const SuperAdminLoginSchema = z.object({
  body: z.object({
    username: z.string({ required_error: 'Username wajib diisi' }).min(1, 'Username tidak boleh kosong'),
    password: z.string({ required_error: 'Password wajib diisi' }).min(1, 'Password tidak boleh kosong')
  })
});

export const OwnerLoginSchema = z.object({
  body: z.object({
    username: z.string({ required_error: 'Username wajib diisi' }).min(1, 'Username tidak boleh kosong'),
    password: z.string({ required_error: 'Password wajib diisi' }).min(1, 'Password tidak boleh kosong')
  })
});

export const ResidentLoginSchema = z.object({
  body: z.object({
    roomNo: z.string({ required_error: 'Nomor kamar wajib diisi' }).min(1, 'Nomor kamar tidak boleh kosong'),
    pin: z.string({ required_error: 'PIN 6 digit wajib diisi' }).regex(/^\d{6}$/, 'PIN harus terdiri dari tepat 6 digit angka')
  })
});
