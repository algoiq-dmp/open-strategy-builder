import { IsString, IsEmail, MinLength, IsOptional, IsIn, Matches } from 'class-validator';

export class LoginDto {
  @IsString()
  @MinLength(1)
  loginId: string;

  @IsString()
  @MinLength(1)
  password: string;
}

export class RegisterDto {
  @IsEmail()
  email: string;

  @IsString()
  @MinLength(1)
  name: string;

  @IsString()
  @MinLength(8)
  @Matches(/^(?=.*[A-Z])(?=.*[0-9])/, { message: 'Password must contain at least one uppercase letter and one digit' })
  password: string;

  @IsOptional() @IsIn(['viewer'])
  role?: string;

  @IsOptional() @IsString()
  desk?: string;
}

export class RefreshDto {
  @IsOptional()
  @IsString()
  refreshToken?: string;
}
