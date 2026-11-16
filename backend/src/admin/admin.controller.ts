import { Controller } from '@nestjs/common';

@Controller('admin')
// ACC-14 BLOCKED: Member 1's authentication/admin guards are unavailable.
// Do not add GET /api/admin/accounts until both guards are integrated.
// ACC-13: POST /api/admin/moderators is also blocked on guards, compatible
// moderator creation/first-login-password interfaces and provider verification.
// ACC-16: suspension/reactivation handlers remain absent until Member 1's
// guards and account-status persistence interface are available.
// ACC-15: moderator and provider status handlers are also blocked on owner
// persistence, provider lookup, notifications and authentication/admin guards.
// ACC-07a: no password-reset route until Member 1 provides secure persistence,
// forced password-change enforcement and authentication/admin guards.
// ACC-17: no GET /api/admin/bookings until Member 4's read adapter and Member 1's
// authentication/admin guards are integrated.
// GEN-10: report listing/resolution and direct hide/delete routes remain absent
// until Member 1's guards and Members 6/7 owner interfaces are integrated.
export class AdminController {}
