'use strict';

const { Router } = require('express');
const searchController = require('./search.controller');
const { authenticate } = require('../../middlewares/auth');
const { validate } = require('../../middlewares/validate');
const { searchSchema } = require('./search.schema');

const router = Router();

router.use(authenticate);

/**
 * @swagger
 * /search:
 *   get:
 *     tags: [Search]
 *     summary: Search profiles with filters
 *     description: |
 *       Basic filters are available to all users. Advanced filters (income, complexion, keyword) require an active Premium subscription.
 *       Free users are limited to 10 profile views per day.
 *     parameters:
 *       - in: query
 *         name: page
 *         schema: { type: integer, default: 1 }
 *       - in: query
 *         name: limit
 *         schema: { type: integer, default: 20, maximum: 50 }
 *       - in: query
 *         name: gender
 *         schema: { type: string, enum: [MALE, FEMALE] }
 *       - in: query
 *         name: minAge
 *         schema: { type: integer, example: 22 }
 *       - in: query
 *         name: maxAge
 *         schema: { type: integer, example: 30 }
 *       - in: query
 *         name: minHeight
 *         schema: { type: integer, description: Height in feet }
 *       - in: query
 *         name: maxHeight
 *         schema: { type: integer }
 *       - in: query
 *         name: division
 *         schema: { type: string, example: Dhaka }
 *       - in: query
 *         name: district
 *         schema: { type: string, example: Dhaka }
 *       - in: query
 *         name: maritalStatus
 *         schema: { type: string, enum: [NEVER_MARRIED, DIVORCED, WIDOWED] }
 *       - in: query
 *         name: education
 *         schema: { type: string, enum: [SSC, HSC, BACHELOR, MASTERS, PHD, MADRASA, OTHER] }
 *       - in: query
 *         name: religion
 *         schema: { type: string, enum: [ISLAM, HINDUISM, BUDDHISM, CHRISTIANITY, OTHER] }
 *       - in: query
 *         name: incomeRange
 *         schema: { type: string, description: "Premium only — e.g. 50000-80000" }
 *       - in: query
 *         name: complexion
 *         schema: { type: string, enum: [FAIR, WHEATISH, DARK], description: Premium only }
 *       - in: query
 *         name: keyword
 *         schema: { type: string, description: Premium only — searches biography text }
 *       - in: query
 *         name: sortBy
 *         schema: { type: string, enum: [lastActive, newest], default: lastActive }
 *     responses:
 *       200:
 *         description: Paginated search results
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean }
 *                 data:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/UserProfile'
 *                 pagination:
 *                   $ref: '#/components/schemas/PaginationMeta'
 *       401:
 *         $ref: '#/components/responses/Unauthorized'
 */
router.get('/', validate(searchSchema), searchController.search);

/**
 * @swagger
 * /search/suggestions:
 *   get:
 *     tags: [Search]
 *     summary: Get AI-based match suggestions (Premium)
 *     description: Returns top 5–10 profiles scored against the user's partner preferences. Requires Gold plan or above.
 *     responses:
 *       200:
 *         description: Suggested matches with compatibility scores
 *         content:
 *           application/json:
 *             schema:
 *               allOf:
 *                 - $ref: '#/components/schemas/SuccessResponse'
 *                 - type: object
 *                   properties:
 *                     data:
 *                       type: array
 *                       items:
 *                         $ref: '#/components/schemas/MatchSuggestion'
 *       401:
 *         $ref: '#/components/responses/Unauthorized'
 *       403:
 *         description: Gold or Platinum plan required
 */
router.get('/suggestions', searchController.getSuggestions);

module.exports = router;
