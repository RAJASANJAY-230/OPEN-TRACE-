# OpenTrace

**Trace open-source project dependencies and follow publicly documented treasury transfers with transparent provenance.**

## Problem

Open-source projects can depend on many packages, and public funding can pass through multiple wallets before reaching contributors. It can be difficult to understand these relationships, follow the movement of funds, and distinguish verified information from inferred connections.

## Solution

OpenTrace brings project dependency information and publicly documented treasury-transfer information into one interface. It helps users inspect dependency relationships, explore a funding trail, and understand the evidence behind each displayed connection.

## Core Workflow

1. Search for or import an open-source project.
2. Inspect its package dependency graph.
3. Select a publicly documented treasury or funding source.
4. Explore the available transfer trail from the source wallet to the treasury and onward to contributors.
5. Review the provenance label attached to each relationship.

## Provenance Labels

- **On-chain verified** — supported by available on-chain transaction data.
- **Source verified** — supported by a publicly documented source.
- **Inferred** — a relationship inferred from available information and not presented as verified.

OpenTrace should clearly distinguish verified evidence from inferred relationships.

## Intended Users

- Open-source project maintainers
- Researchers investigating project dependencies
- Contributors and community members
- People reviewing publicly documented project funding

## Technology

Add the technologies actually used by this repository, for example:
- Frontend: [actual framework]
- Backend: [actual backend, or “None”]
- Data sources: [actual sources]
- Blockchain support: [actual networks, or “Not connected”]

## Current Implementation

List only features that work in the current version:
- [Implemented feature]
- [Implemented feature]
- [Implemented feature]

## Limitations and Assumptions

- OpenTrace uses publicly available information.
- A displayed relationship is not automatically proof of ownership or intent.
- Inferred relationships are labeled as inferred.
- Missing or unavailable data may prevent a complete trace.
- [Add any other real limitations of your implementation.]

## Run Locally

Provide the exact commands required by this repository.

## Project Vertical

[Write the exact challenge vertical/persona selected for your submission.]

## How the Solution Works

[Explain how the app obtains data, processes it, and presents the results. Describe the actual implementation.]

## Assumptions

[List the assumptions made by your solution.]
