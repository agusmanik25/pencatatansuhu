export class AppError extends Error {
  constructor(message,status=400){super(message);this.status=status;}
}
export const publicError = e => e instanceof AppError ? e : new AppError('Operasi gagal. Periksa konfigurasi dan koneksi, lalu coba kembali.',500);
