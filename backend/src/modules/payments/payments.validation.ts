import { z } from 'zod';

export const SubmitTransferPaymentSchema = z.object({
  params: z.object({
    id: z.string().uuid('ID tagihan harus berformat UUID')
  }),
  body: z.object({
    amount: z.coerce.number().positive('Nominal pembayaran harus lebih dari 0').optional()
  })
});

export const CashPaymentSchema = z.object({
  body: z.object({
    invoiceId: z.string().uuid('ID tagihan harus berformat UUID'),
    residentId: z.string().uuid('ID penghuni harus berformat UUID'),
    amount: z.coerce.number().positive('Nominal pembayaran harus lebih dari 0'),
    paidAt: z.string().regex(/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2})?/).optional()
  })
});

export const VerifyPaymentSchema = z.object({
  params: z.object({
    id: z.string().uuid('ID pembayaran harus berformat UUID')
  })
});

export const RejectPaymentSchema = z.object({
  params: z.object({
    id: z.string().uuid('ID pembayaran harus berformat UUID')
  }),
  body: z.object({
    reason: z.string({ required_error: 'Alasan penolakan wajib diisi' }).min(1, 'Alasan penolakan tidak boleh kosong')
  })
});

export const PaymentIdParamSchema = z.object({
  params: z.object({
    id: z.string().uuid('ID pembayaran harus berformat UUID')
  })
});
