'use strict';

const swaggerJsdoc = require('swagger-jsdoc');
const path = require('path');

const options = {
  definition: {
    openapi: '3.0.3',
    info: {
      title: 'BondhonApp API',
      version: '1.0.0',
      description:
        'Bangladesh Matrimonial Platform — REST API documentation.\n\n' +
        '**Authentication:** Use `POST /auth/login` to get an access token, then click **Authorize** and enter `Bearer <token>`.',
      contact: { name: 'BondhonApp Team', email: 'dev@bondhonapp.com' },
    },
    servers: [
      { url: 'http://localhost:5000/api/v1', description: 'Local development' },
      { url: 'https://api.bondhonapp.com/api/v1', description: 'Production' },
    ],
    tags: [
      { name: 'Auth',         description: 'Registration, login, OTP verification' },
      { name: 'Users',        description: 'User account management' },
      { name: 'Profiles',     description: 'Matrimonial profile CRUD & photos' },
      { name: 'Search',       description: 'Profile search & AI match suggestions' },
      { name: 'Connections',  description: 'Interest requests & accepted connections' },
      { name: 'Messages',     description: 'In-app messaging (Premium)' },
      { name: 'Shortlist',    description: 'Saved / bookmarked profiles' },
      { name: 'Subscriptions', description: 'Plans & active subscription status' },
      { name: 'Payments',     description: 'Payment history & gateway webhooks' },
      { name: 'Agents',       description: 'Agent dashboard, referrals & commissions' },
      { name: 'Notifications', description: 'In-app notification inbox' },
      { name: 'Verification', description: 'NID document verification queue' },
      { name: 'Stories',      description: 'Success stories submission & moderation' },
      { name: 'Reports',      description: 'User reports & block list' },
      { name: 'Locations',    description: 'Bangladesh administrative divisions' },
      { name: 'Admin',        description: 'Super-admin dashboard, settings & analytics' },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
        },
      },
      // ── Reusable response envelopes ──────────────────────────────────────
      responses: {
        Unauthorized: {
          description: 'Missing or invalid access token',
          content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } },
        },
        Forbidden: {
          description: 'Insufficient role / permissions',
          content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } },
        },
        NotFound: {
          description: 'Resource not found',
          content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } },
        },
        ValidationError: {
          description: 'Request body / query validation failed',
          content: { 'application/json': { schema: { $ref: '#/components/schemas/ValidationErrorResponse' } } },
        },
        TooManyRequests: {
          description: 'Rate limit exceeded',
          content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } },
        },
      },
      // ── Schemas ───────────────────────────────────────────────────────────
      schemas: {
        // ── Common ──────────────────────────────────────────────────────────
        ErrorResponse: {
          type: 'object',
          properties: {
            success: { type: 'boolean', example: false },
            message: { type: 'string', example: 'Unauthorized' },
          },
        },
        ValidationErrorResponse: {
          type: 'object',
          properties: {
            success: { type: 'boolean', example: false },
            message: { type: 'string', example: 'Validation failed' },
            errors: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  field: { type: 'string', example: 'body.email' },
                  message: { type: 'string', example: 'Invalid email address' },
                },
              },
            },
          },
        },
        SuccessResponse: {
          type: 'object',
          properties: {
            success: { type: 'boolean', example: true },
            message: { type: 'string', example: 'Success' },
          },
        },
        PaginationMeta: {
          type: 'object',
          properties: {
            total:      { type: 'integer', example: 150 },
            page:       { type: 'integer', example: 1 },
            limit:      { type: 'integer', example: 20 },
            totalPages: { type: 'integer', example: 8 },
            hasNext:    { type: 'boolean', example: true },
            hasPrev:    { type: 'boolean', example: false },
          },
        },

        // ── Auth ────────────────────────────────────────────────────────────
        RegisterRequest: {
          type: 'object',
          required: ['email', 'password'],
          properties: {
            email:     { type: 'string', format: 'email', example: 'user@example.com' },
            password:  { type: 'string', minLength: 8, example: 'Secret@123' },
            agentCode: { type: 'string', example: 'AGT-ABC123', description: 'Optional referral code from an agent' },
          },
        },
        VerifyOtpRequest: {
          type: 'object',
          required: ['email', 'otp', 'purpose'],
          properties: {
            email:   { type: 'string', format: 'email' },
            otp:     { type: 'string', minLength: 6, maxLength: 6, example: '482910' },
            purpose: { type: 'string', enum: ['REGISTRATION', 'PASSWORD_RESET', 'EMAIL_CHANGE'] },
          },
        },
        ResendOtpRequest: {
          type: 'object',
          required: ['email', 'purpose'],
          properties: {
            email:   { type: 'string', format: 'email' },
            purpose: { type: 'string', enum: ['REGISTRATION', 'PASSWORD_RESET', 'EMAIL_CHANGE'] },
          },
        },
        LoginRequest: {
          type: 'object',
          required: ['email', 'password'],
          properties: {
            email:    { type: 'string', format: 'email', example: 'user@example.com' },
            password: { type: 'string', example: 'Secret@123' },
          },
        },
        AuthTokens: {
          type: 'object',
          properties: {
            accessToken:  { type: 'string' },
            refreshToken: { type: 'string' },
            user: { $ref: '#/components/schemas/UserSummary' },
          },
        },
        RefreshTokenRequest: {
          type: 'object',
          required: ['refreshToken'],
          properties: { refreshToken: { type: 'string' } },
        },
        ForgotPasswordRequest: {
          type: 'object',
          required: ['email'],
          properties: { email: { type: 'string', format: 'email' } },
        },
        ResetPasswordRequest: {
          type: 'object',
          required: ['email', 'otp', 'newPassword'],
          properties: {
            email:       { type: 'string', format: 'email' },
            otp:         { type: 'string', minLength: 6, maxLength: 6 },
            newPassword: { type: 'string', minLength: 8 },
          },
        },

        // ── User ────────────────────────────────────────────────────────────
        UserSummary: {
          type: 'object',
          properties: {
            id:         { type: 'string', format: 'uuid' },
            email:      { type: 'string', format: 'email' },
            phone:      { type: 'string', nullable: true },
            role:       { type: 'string', enum: ['SUPER_ADMIN', 'AGENT', 'USER'] },
            isActive:   { type: 'boolean' },
            isVerified: { type: 'boolean' },
            createdAt:  { type: 'string', format: 'date-time' },
          },
        },
        ChangePasswordRequest: {
          type: 'object',
          required: ['currentPassword', 'newPassword'],
          properties: {
            currentPassword: { type: 'string' },
            newPassword:     { type: 'string', minLength: 8 },
          },
        },
        GrantPremiumRequest: {
          type: 'object',
          required: ['planId', 'expiresAt'],
          properties: {
            planId:    { type: 'string', format: 'uuid' },
            expiresAt: { type: 'string', format: 'date-time' },
          },
        },

        // ── Profile ─────────────────────────────────────────────────────────
        ProfileBase: {
          type: 'object',
          properties: {
            fullName:      { type: 'string', example: 'Md. Tariqul Islam' },
            dateOfBirth:   { type: 'string', format: 'date', example: '1995-06-15' },
            gender:        { type: 'string', enum: ['MALE', 'FEMALE'] },
            heightFeet:    { type: 'integer', example: 5 },
            heightInches:  { type: 'integer', example: 7 },
            complexion:    { type: 'string', enum: ['FAIR', 'WHEATISH', 'DARK'] },
            weightKg:      { type: 'number', example: 70 },
            bloodGroup:    { type: 'string', example: 'B+', nullable: true },
            maritalStatus: { type: 'string', enum: ['NEVER_MARRIED', 'DIVORCED', 'WIDOWED'] },
            numberOfChildren: { type: 'integer', default: 0 },
            disabilityInfo:   { type: 'string', nullable: true },
            religion:         { type: 'string', enum: ['ISLAM', 'HINDUISM', 'BUDDHISM', 'CHRISTIANITY', 'OTHER'] },
            currentCountry:   { type: 'string', example: 'Bangladesh', nullable: true },
            currentCity:      { type: 'string', example: 'Dhaka', nullable: true },
            permanentDivision: { type: 'string', example: 'Dhaka', nullable: true },
            permanentDistrict: { type: 'string', example: 'Dhaka', nullable: true },
            permanentUpazila:  { type: 'string', example: 'Dhanmondi', nullable: true },
            aboutMe:              { type: 'string', maxLength: 500, nullable: true },
            partnerExpectations:  { type: 'string', maxLength: 300, nullable: true },
          },
        },
        UserProfile: {
          allOf: [
            { $ref: '#/components/schemas/ProfileBase' },
            {
              type: 'object',
              properties: {
                id:                  { type: 'string', format: 'uuid' },
                userId:              { type: 'string', format: 'uuid' },
                profileStatus:       { type: 'string', enum: ['ACTIVE', 'HIDDEN', 'DEACTIVATED', 'PROPOSAL_FIXED'] },
                profileCompletionPct: { type: 'integer', example: 75 },
                phoneVerified:       { type: 'boolean' },
                nidVerified:         { type: 'boolean' },
                premiumBadge:        { type: 'boolean' },
                successBadge:        { type: 'boolean' },
                lastActiveAt:        { type: 'string', format: 'date-time', nullable: true },
                createdAt:           { type: 'string', format: 'date-time' },
                updatedAt:           { type: 'string', format: 'date-time' },
              },
            },
          ],
        },
        ReligiousDetailRequest: {
          type: 'object',
          required: ['religion', 'details'],
          properties: {
            religion: { type: 'string', enum: ['ISLAM', 'HINDUISM', 'BUDDHISM', 'CHRISTIANITY', 'OTHER'] },
            details: {
              type: 'object',
              description: 'Fields vary by religion. Islam: mazhab, prayerHabit, purdahHijab, beard, religiousPracticeLevel, sectTolerance, tablighAssociation. Hinduism: casteVarna, gotra, pujaPractice, kundliAvailable, vegetarian, religiousPracticeLevel. Buddhism: buddhistSchool, ethnicCommunity, templeAttendance, fivePrecepts, vegetarian, religiousPracticeLevel. Christianity: churchDenomination, churchAttendance, bibleReadingHabit, baptized, religiousPracticeLevel, sameDenominationMarriage.',
              example: { prayerHabit: '5 times daily', religiousPracticeLevel: 'Moderate', purdahHijab: 'Yes' },
            },
          },
        },
        EducationCareerRequest: {
          type: 'object',
          required: ['educationLevel'],
          properties: {
            educationLevel:    { type: 'string', enum: ['BELOW_SSC','SSC','HSC','DIPLOMA','BACHELOR','MASTERS','PHD','MADRASA','OTHER'] },
            institutionName:   { type: 'string', example: 'University of Dhaka', nullable: true },
            subjectField:      { type: 'string', example: 'Computer Science', nullable: true },
            profession:        { type: 'string', example: 'Software Engineer', nullable: true },
            monthlyIncomeRange: { type: 'string', example: '50000-80000', nullable: true },
          },
        },
        FamilyBackgroundRequest: {
          type: 'object',
          required: ['fatherName', 'motherName', 'familyType', 'financialStatus'],
          properties: {
            fatherName:       { type: 'string' },
            fatherOccupation: { type: 'string', nullable: true },
            motherName:       { type: 'string' },
            motherOccupation: { type: 'string', nullable: true },
            brothersCount:    { type: 'integer', default: 0 },
            brothersMarried:  { type: 'integer', default: 0 },
            sistersCount:     { type: 'integer', default: 0 },
            sistersMarried:   { type: 'integer', default: 0 },
            familyType:       { type: 'string', enum: ['JOINT', 'NUCLEAR'] },
            financialStatus:  { type: 'string', enum: ['LOWER_MIDDLE', 'MIDDLE', 'UPPER_MIDDLE', 'AFFLUENT'] },
          },
        },
        PartnerPreferenceRequest: {
          type: 'object',
          properties: {
            minAge:                   { type: 'integer', example: 22 },
            maxAge:                   { type: 'integer', example: 30 },
            minHeightFeet:            { type: 'integer', example: 5 },
            maxHeightFeet:            { type: 'integer', example: 6 },
            preferredEducationLevels: { type: 'array', items: { type: 'string' }, example: ['BACHELOR', 'MASTERS'] },
            preferredDistricts:       { type: 'array', items: { type: 'string' }, example: ['Dhaka', 'Chittagong'] },
            religiousPreference:      { type: 'string', example: 'Practicing', nullable: true },
            professionPreference:     { type: 'string', example: 'Any', nullable: true },
            openToPreviouslyMarried:  { type: 'string', enum: ['YES', 'NO', 'MAYBE'], default: 'NO' },
            openToWithChildren:       { type: 'string', enum: ['YES', 'NO', 'MAYBE'], default: 'NO' },
          },
        },
        UserPhoto: {
          type: 'object',
          properties: {
            id:           { type: 'string', format: 'uuid' },
            photoUrl:     { type: 'string', format: 'uri' },
            isPrimary:    { type: 'boolean' },
            visibility:   { type: 'string', enum: ['PUBLIC', 'MEMBERS_ONLY', 'CONNECTIONS_ONLY', 'HIDDEN'] },
            displayOrder: { type: 'integer' },
            createdAt:    { type: 'string', format: 'date-time' },
          },
        },
        GuardianInfoRequest: {
          type: 'object',
          required: ['guardianName', 'relationship', 'phone'],
          properties: {
            guardianName:     { type: 'string', example: 'Abdul Karim' },
            relationship:     { type: 'string', example: 'Father' },
            phone:            { type: 'string', example: '+8801711000000' },
            isPrimaryContact: { type: 'boolean', default: false },
          },
        },
        VisibilityRequest: {
          type: 'object',
          properties: {
            profileStatus: { type: 'string', enum: ['ACTIVE', 'HIDDEN'] },
            showFullName:  { type: 'boolean' },
          },
        },

        // ── Search ──────────────────────────────────────────────────────────
        SearchQuery: {
          type: 'object',
          properties: {
            page:          { type: 'integer', default: 1 },
            limit:         { type: 'integer', default: 20 },
            gender:        { type: 'string', enum: ['MALE', 'FEMALE'] },
            minAge:        { type: 'integer' },
            maxAge:        { type: 'integer' },
            minHeight:     { type: 'integer', description: 'Height in feet' },
            maxHeight:     { type: 'integer' },
            division:      { type: 'string' },
            district:      { type: 'string' },
            maritalStatus: { type: 'string', enum: ['NEVER_MARRIED', 'DIVORCED', 'WIDOWED'] },
            education:     { type: 'string' },
            religion:      { type: 'string', enum: ['ISLAM', 'HINDUISM', 'BUDDHISM', 'CHRISTIANITY', 'OTHER'] },
            incomeRange:   { type: 'string', description: 'Premium only' },
            complexion:    { type: 'string', description: 'Premium only' },
            keyword:       { type: 'string', description: 'Search in bio (Premium only)' },
            sortBy:        { type: 'string', enum: ['lastActive', 'newest'], default: 'lastActive' },
          },
        },
        MatchSuggestion: {
          type: 'object',
          properties: {
            userId:     { type: 'string', format: 'uuid' },
            matchScore: { type: 'integer', example: 82, description: 'Compatibility % based on mutual preferences' },
            profile:    { $ref: '#/components/schemas/UserProfile' },
          },
        },

        // ── Connections ──────────────────────────────────────────────────────
        Interest: {
          type: 'object',
          properties: {
            id:          { type: 'string', format: 'uuid' },
            senderId:    { type: 'string', format: 'uuid' },
            receiverId:  { type: 'string', format: 'uuid' },
            status:      { type: 'string', enum: ['PENDING', 'ACCEPTED', 'DECLINED', 'EXPIRED'] },
            sentAt:      { type: 'string', format: 'date-time' },
            respondedAt: { type: 'string', format: 'date-time', nullable: true },
          },
        },
        RespondInterestRequest: {
          type: 'object',
          required: ['action'],
          properties: {
            action: { type: 'string', enum: ['ACCEPTED', 'DECLINED'] },
          },
        },
        Connection: {
          type: 'object',
          properties: {
            id:          { type: 'string', format: 'uuid' },
            user1Id:     { type: 'string', format: 'uuid' },
            user2Id:     { type: 'string', format: 'uuid' },
            connectedAt: { type: 'string', format: 'date-time' },
          },
        },

        // ── Messages ────────────────────────────────────────────────────────
        Message: {
          type: 'object',
          properties: {
            id:           { type: 'string', format: 'uuid' },
            connectionId: { type: 'string', format: 'uuid' },
            senderId:     { type: 'string', format: 'uuid' },
            content:      { type: 'string' },
            isRead:       { type: 'boolean' },
            readAt:       { type: 'string', format: 'date-time', nullable: true },
            createdAt:    { type: 'string', format: 'date-time' },
          },
        },
        SendMessageRequest: {
          type: 'object',
          required: ['content'],
          properties: { content: { type: 'string', maxLength: 2000 } },
        },

        // ── Subscriptions ────────────────────────────────────────────────────
        SubscriptionPlan: {
          type: 'object',
          properties: {
            id:             { type: 'string', format: 'uuid' },
            name:           { type: 'string', enum: ['FREE', 'SILVER', 'GOLD', 'PLATINUM', 'ANNUAL'] },
            durationMonths: { type: 'integer', example: 3 },
            priceBdt:       { type: 'number', example: 1199 },
            features:       { type: 'object', example: { messaging: true, aiMatches: true, dailyInterests: -1 } },
            isActive:       { type: 'boolean' },
          },
        },
        Subscription: {
          type: 'object',
          properties: {
            id:        { type: 'string', format: 'uuid' },
            planId:    { type: 'string', format: 'uuid' },
            startedAt: { type: 'string', format: 'date-time' },
            expiresAt: { type: 'string', format: 'date-time' },
            isActive:  { type: 'boolean' },
            plan:      { $ref: '#/components/schemas/SubscriptionPlan' },
          },
        },
        CheckoutRequest: {
          type: 'object',
          required: ['planId', 'paymentMethod'],
          properties: {
            planId:        { type: 'string', format: 'uuid' },
            paymentMethod: { type: 'string', enum: ['BKASH', 'NAGAD', 'ROCKET', 'VISA', 'MASTERCARD'] },
          },
        },

        // ── Payments ────────────────────────────────────────────────────────
        Payment: {
          type: 'object',
          properties: {
            id:                  { type: 'string', format: 'uuid' },
            amountBdt:           { type: 'number', example: 1199 },
            paymentMethod:       { type: 'string', enum: ['BKASH', 'NAGAD', 'ROCKET', 'VISA', 'MASTERCARD'] },
            status:              { type: 'string', enum: ['PENDING', 'SUCCESS', 'FAILED', 'REFUNDED'] },
            gatewayTransactionId: { type: 'string', nullable: true },
            createdAt:           { type: 'string', format: 'date-time' },
          },
        },

        // ── Agents ──────────────────────────────────────────────────────────
        Agent: {
          type: 'object',
          properties: {
            id:               { type: 'string', format: 'uuid' },
            userId:           { type: 'string', format: 'uuid' },
            referralCode:     { type: 'string', example: 'AGT-DHAKA01' },
            assignedDivision: { type: 'string', example: 'Dhaka', nullable: true },
            commissionRate:   { type: 'number', example: 20.00 },
            isActive:         { type: 'boolean' },
            createdAt:        { type: 'string', format: 'date-time' },
          },
        },
        CreateAgentRequest: {
          type: 'object',
          required: ['name', 'email', 'phone'],
          properties: {
            name:             { type: 'string', example: 'Rahim Uddin' },
            email:            { type: 'string', format: 'email' },
            phone:            { type: 'string', example: '+8801711000000' },
            assignedDivision: { type: 'string', example: 'Chittagong', nullable: true },
            commissionRate:   { type: 'number', example: 20, default: 20 },
            password:         { type: 'string', minLength: 8 },
          },
        },
        AgentDashboard: {
          type: 'object',
          properties: {
            totalReferredUsers:  { type: 'integer' },
            activePremiumUsers:  { type: 'integer' },
            thisMonthReferrals:  { type: 'integer' },
            totalCommissionEarned: { type: 'number' },
            pendingCommission:   { type: 'number' },
            paidCommission:      { type: 'number' },
            referralCode:        { type: 'string' },
          },
        },
        PayoutRequest: {
          type: 'object',
          required: ['requestedAmount', 'payoutMethod', 'payoutAccount'],
          properties: {
            requestedAmount: { type: 'number', example: 2500 },
            payoutMethod:    { type: 'string', enum: ['BKASH', 'BANK_TRANSFER'] },
            payoutAccount:   { type: 'string', example: '01711000000', description: 'bKash number or bank account' },
          },
        },
        AgentPayout: {
          type: 'object',
          properties: {
            id:              { type: 'string', format: 'uuid' },
            requestedAmount: { type: 'number' },
            status:          { type: 'string', enum: ['PENDING', 'APPROVED', 'REJECTED', 'PAID'] },
            payoutMethod:    { type: 'string' },
            transactionRef:  { type: 'string', nullable: true },
            adminNote:       { type: 'string', nullable: true },
            requestedAt:     { type: 'string', format: 'date-time' },
            processedAt:     { type: 'string', format: 'date-time', nullable: true },
          },
        },

        // ── Notifications ────────────────────────────────────────────────────
        Notification: {
          type: 'object',
          properties: {
            id:        { type: 'string', format: 'uuid' },
            type:      { type: 'string', example: 'NEW_INTEREST' },
            title:     { type: 'string', example: 'New Interest Received' },
            body:      { type: 'string', example: 'Someone sent you an interest!' },
            isRead:    { type: 'boolean' },
            data:      { type: 'object', nullable: true },
            createdAt: { type: 'string', format: 'date-time' },
          },
        },

        // ── NID Verification ────────────────────────────────────────────────
        NidVerification: {
          type: 'object',
          properties: {
            id:              { type: 'string', format: 'uuid' },
            status:          { type: 'string', enum: ['PENDING', 'APPROVED', 'REJECTED'] },
            rejectionReason: { type: 'string', nullable: true },
            submittedAt:     { type: 'string', format: 'date-time' },
            reviewedAt:      { type: 'string', format: 'date-time', nullable: true },
          },
        },
        RejectNidRequest: {
          type: 'object',
          required: ['reason'],
          properties: {
            reason: {
              type: 'string',
              enum: ['Blurry image', 'NID not matching selfie', 'Expired NID', 'Incomplete submission'],
            },
          },
        },

        // ── Success Stories ──────────────────────────────────────────────────
        SuccessStory: {
          type: 'object',
          properties: {
            id:          { type: 'string', format: 'uuid' },
            storyText:   { type: 'string' },
            photoUrl:    { type: 'string', format: 'uri', nullable: true },
            status:      { type: 'string', enum: ['PENDING', 'APPROVED', 'REJECTED'] },
            publishedAt: { type: 'string', format: 'date-time', nullable: true },
            createdAt:   { type: 'string', format: 'date-time' },
          },
        },
        SubmitStoryRequest: {
          type: 'object',
          required: ['storyText'],
          properties: {
            storyText: { type: 'string', maxLength: 5000 },
            user2Id:   { type: 'string', format: 'uuid', description: 'Optional: partner user ID', nullable: true },
          },
        },

        // ── Reports ──────────────────────────────────────────────────────────
        Report: {
          type: 'object',
          properties: {
            id:             { type: 'string', format: 'uuid' },
            reportedUserId: { type: 'string', format: 'uuid' },
            reason:         { type: 'string', enum: ['FAKE_PROFILE', 'HARASSMENT', 'INAPPROPRIATE_PHOTO', 'SPAM'] },
            description:    { type: 'string', nullable: true },
            status:         { type: 'string', enum: ['PENDING', 'REVIEWED', 'ACTION_TAKEN', 'DISMISSED'] },
            adminAction:    { type: 'string', enum: ['NONE', 'WARNED', 'SUSPENDED', 'BANNED'] },
            createdAt:      { type: 'string', format: 'date-time' },
          },
        },
        FileReportRequest: {
          type: 'object',
          required: ['reason'],
          properties: {
            reason:      { type: 'string', enum: ['FAKE_PROFILE', 'HARASSMENT', 'INAPPROPRIATE_PHOTO', 'SPAM'] },
            description: { type: 'string', nullable: true },
          },
        },
        ReviewReportRequest: {
          type: 'object',
          required: ['status', 'adminAction'],
          properties: {
            status:      { type: 'string', enum: ['REVIEWED', 'ACTION_TAKEN', 'DISMISSED'] },
            adminAction: { type: 'string', enum: ['NONE', 'WARNED', 'SUSPENDED', 'BANNED'] },
          },
        },

        // ── Locations ────────────────────────────────────────────────────────
        Location: {
          type: 'object',
          properties: {
            id:       { type: 'integer' },
            type:     { type: 'string', enum: ['DIVISION', 'DISTRICT', 'UPAZILA', 'UNION'] },
            nameEn:   { type: 'string', example: 'Dhaka' },
            nameBn:   { type: 'string', example: 'ঢাকা' },
            parentId: { type: 'integer', nullable: true },
          },
        },

        // ── Admin ────────────────────────────────────────────────────────────
        AdminDashboard: {
          type: 'object',
          properties: {
            totalUsers:             { type: 'integer' },
            totalPremiumUsers:      { type: 'integer' },
            newUsersToday:          { type: 'integer' },
            totalRevenue:           { type: 'number' },
            revenueToday:           { type: 'number' },
            pendingNidVerifications: { type: 'integer' },
            reportedProfiles:       { type: 'integer' },
            pendingStories:         { type: 'integer' },
            activeAgents:           { type: 'integer' },
          },
        },
        PlatformSetting: {
          type: 'object',
          properties: {
            key:         { type: 'string', example: 'global_commission_rate' },
            value:       { type: 'string', example: '20' },
            valueType:   { type: 'string', enum: ['STRING', 'NUMBER', 'BOOLEAN', 'JSON'] },
            description: { type: 'string', nullable: true },
          },
        },
        UpdateSettingRequest: {
          type: 'object',
          required: ['key', 'value'],
          properties: {
            key:   { type: 'string' },
            value: { type: 'string' },
          },
        },
        Banner: {
          type: 'object',
          properties: {
            id:            { type: 'string', format: 'uuid' },
            title:         { type: 'string' },
            imageUrl:      { type: 'string', format: 'uri' },
            linkUrl:       { type: 'string', format: 'uri', nullable: true },
            position:      { type: 'integer' },
            isActive:      { type: 'boolean' },
            scheduledFrom: { type: 'string', format: 'date-time', nullable: true },
            scheduledTo:   { type: 'string', format: 'date-time', nullable: true },
          },
        },
        BannerRequest: {
          type: 'object',
          required: ['title', 'imageUrl'],
          properties: {
            title:         { type: 'string' },
            imageUrl:      { type: 'string', format: 'uri' },
            linkUrl:       { type: 'string', format: 'uri', nullable: true },
            position:      { type: 'integer', default: 0 },
            isActive:      { type: 'boolean', default: true },
            scheduledFrom: { type: 'string', format: 'date-time', nullable: true },
            scheduledTo:   { type: 'string', format: 'date-time', nullable: true },
          },
        },
        Announcement: {
          type: 'object',
          properties: {
            id:             { type: 'string', format: 'uuid' },
            title:          { type: 'string' },
            body:           { type: 'string' },
            targetAudience: { type: 'string', enum: ['ALL', 'PREMIUM', 'FREE', 'AGENTS'] },
            isActive:       { type: 'boolean' },
            expiresAt:      { type: 'string', format: 'date-time', nullable: true },
            createdAt:      { type: 'string', format: 'date-time' },
          },
        },
        AnnouncementRequest: {
          type: 'object',
          required: ['title', 'body'],
          properties: {
            title:          { type: 'string' },
            body:           { type: 'string' },
            targetAudience: { type: 'string', enum: ['ALL', 'PREMIUM', 'FREE', 'AGENTS'], default: 'ALL' },
            expiresAt:      { type: 'string', format: 'date-time', nullable: true },
          },
        },
        AuditLog: {
          type: 'object',
          properties: {
            id:         { type: 'string', format: 'uuid' },
            adminId:    { type: 'string', format: 'uuid' },
            action:     { type: 'string' },
            entityType: { type: 'string' },
            entityId:   { type: 'string' },
            ipAddress:  { type: 'string', nullable: true },
            createdAt:  { type: 'string', format: 'date-time' },
          },
        },
      },
    },
    security: [{ bearerAuth: [] }],
  },
  apis: [
    path.join(process.cwd(), 'src/modules/**/*.routes.js').replace(/\\/g, '/'),
  ],
};

const swaggerSpec = swaggerJsdoc(options);

module.exports = swaggerSpec;
