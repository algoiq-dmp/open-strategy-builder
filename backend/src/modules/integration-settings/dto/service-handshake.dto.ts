import { IsBoolean, IsOptional } from 'class-validator';

/** Signed service-to-service handshake payload (no business side effects). */
export class ServiceHandshakeDto {
  @IsOptional()
  @IsBoolean()
  verifyCallback?: boolean;
}
