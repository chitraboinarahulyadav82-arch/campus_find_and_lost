'use strict';

const asyncHandler = require('../utils/asyncHandler');
const claimService = require('../services/claimService');

const createClaim = asyncHandler(async (req, res) => {
  const claim = await claimService.createClaim(
    req.body,
    req.user,
    req.file || null,
    req.ip
  );
  res.status(201).json({
    success: true,
    message: 'Ownership claim submitted successfully. Staff will review it shortly.',
    data: claim,
  });
});

const getClaims = asyncHandler(async (req, res) => {
  const claims = await claimService.listClaims(req.query, req.user);
  res.status(200).json({
    success: true,
    data: claims,
    count: claims.length,
  });
});

const getClaim = asyncHandler(async (req, res) => {
  const claim = await claimService.getClaimById(req.params.id, req.user);
  res.status(200).json({
    success: true,
    data: claim,
  });
});

const updateClaimStatus = asyncHandler(async (req, res) => {
  const claim = await claimService.updateClaimStatus(
    req.params.id,
    req.body,
    req.user,
    req.ip
  );
  res.status(200).json({
    success: true,
    message: `Claim status updated to "${req.body.status}".`,
    data: claim,
  });
});

module.exports = {
  createClaim,
  getClaims,
  getClaim,
  updateClaimStatus,
};
