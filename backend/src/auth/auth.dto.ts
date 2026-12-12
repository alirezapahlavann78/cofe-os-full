import type { LoginRequest, RefreshRequest, RegisterRequest } from '@cafe/contracts/auth';
import { Transform } from 'class-transformer';
import { IsEmail, IsString, Length, Matches, MaxLength, ValidateIf } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
export class LoginDto implements LoginRequest {
  @Transform(trim) @IsEmail() @MaxLength(254) email!: string;
  @IsString() @Length(1, 128) password!: string;
}
export class RegisterDto implements RegisterRequest {
  @Transform(trim) @IsEmail() @MaxLength(254) email!: string;
  @IsString() @Length(8, 72) @Matches(/\S/) password!: string;
  @Transform(trim) @IsString() @Length(2, 100) name!: string;
  @ValidateIf((_, value) => value !== undefined) @Transform(trim) @Matches(/^\+?\d{7,15}$/) phone?: string;
  @ValidateIf((_, value) => value !== undefined)
  @Transform(trim)
  @IsString()
  @Length(2, 100)
  cafeName?: string;
}
export class RefreshDto implements RefreshRequest {
  @ValidateIf((_, value) => value !== undefined) @IsString() @Length(1, 512) refreshToken?: string;
}
