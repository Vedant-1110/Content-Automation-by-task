# Multi-Tenant Data Model (Task D-01)

## Overview
All tenant data is isolated by `workspaceId` (and `creatorId` where applicable). Roles (`ADMIN`, `STRATEGIST`, `APPROVER`, `USER`) belong to `Membership` (linking `User` + `Workspace`), allowing a single user to belong to multiple workspaces with different roles.

## Entity-Relationship Diagram

```mermaid
erDiagram
    User ||--o{ Membership : "has"
    Workspace ||--o{ Membership : "has"
    Workspace ||--o{ Creator : "owns"
    Creator ||--o{ SocialAccount : "owns"
    Workspace ||--o{ SocialAccount : "scopes"
    SocialAccount ||--o| YouTubeChannel : "extends"
    SocialAccount ||--o{ SocialVideo : "has"
    SocialAccount ||--o{ InboxConversation : "has"
    InboxConversation ||--o{ InboxMessage : "contains"

    User {
        string id PK
        string email UK
        string name
        enum role
        boolean isActive
    }
    Workspace {
        string id PK
        string name
        string ownerId FK
    }
    Membership {
        string id PK
        string userId FK
        string workspaceId FK
        enum role
    }
    Creator {
        string id PK
        string workspaceId FK
        string name
        string handle
        string niche
    }
    SocialAccount {
        string id PK
        string workspaceId FK
        string creatorId FK
        enum platform
        string externalId
    }
```

## Isolation Rules
1. Every creator-scoped table carries `workspaceId` (and `creatorId` where applicable) with composite indexes `@@index([workspaceId, creatorId])`.
2. Uniqueness: `@@unique([workspaceId, platform, externalId])` prevents duplicate channel connections within a workspace.
3. Application-level isolation: All tenant queries pass through `scopeToWorkspace(workspaceId)` in `backend/src/utils/tenant.ts`.
