import { IsString, IsEmail, IsOptional, IsBoolean, IsIn, MinLength, Matches } from 'class-validator';

export class CreateUserDto {
  @IsEmail()
  email: string;

  @IsString()
  @MinLength(1)
  name: string;

  @IsString()
  @MinLength(8)
  @Matches(/^(?=.*[A-Z])(?=.*[0-9])/, { message: 'Password must contain at least one uppercase letter and one digit' })
  password: string;

  @IsOptional() @IsIn(['viewer', 'analyst', 'trader', 'risk_approver', 'admin'])
  @IsString()
  role?: string;

  @IsOptional() @IsString()
  desk?: string;
}

export class UpdateUserDto {
  @IsOptional() @IsString()
  name?: string;

  @IsOptional() @IsIn(['viewer', 'analyst', 'trader', 'risk_approver', 'admin'])
  @IsString()
  role?: string;

  @IsOptional() @IsString()
  desk?: string;

  @IsOptional() @IsBoolean()
  isActive?: boolean;
}
