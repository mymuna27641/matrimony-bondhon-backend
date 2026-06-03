'use strict';

const { Router } = require('express');
const locationController = require('./location.controller');

const router = Router();

/**
 * @swagger
 * /locations/divisions:
 *   get:
 *     tags: [Locations]
 *     summary: Get all Bangladesh divisions
 *     security: []
 *     responses:
 *       200:
 *         description: List of 8 divisions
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
 *                         $ref: '#/components/schemas/Location'
 */
router.get('/divisions', locationController.getDivisions);

/**
 * @swagger
 * /locations/districts/{divisionId}:
 *   get:
 *     tags: [Locations]
 *     summary: Get districts in a division
 *     security: []
 *     parameters:
 *       - in: path
 *         name: divisionId
 *         required: true
 *         schema: { type: integer }
 *         description: Division ID from /locations/divisions
 *     responses:
 *       200:
 *         description: Districts list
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
 *                         $ref: '#/components/schemas/Location'
 *       404:
 *         $ref: '#/components/responses/NotFound'
 */
router.get('/districts/:divisionId', locationController.getDistricts);

/**
 * @swagger
 * /locations/upazilas/{districtId}:
 *   get:
 *     tags: [Locations]
 *     summary: Get upazilas in a district
 *     security: []
 *     parameters:
 *       - in: path
 *         name: districtId
 *         required: true
 *         schema: { type: integer }
 *         description: District ID from /locations/districts/{divisionId}
 *     responses:
 *       200:
 *         description: Upazila list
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
 *                         $ref: '#/components/schemas/Location'
 */
router.get('/upazilas/:districtId', locationController.getUpazilas);

module.exports = router;
