import type { Request, Response } from "express"
import { AuthUser } from "../middleware/mwTypes"
import { jobsContainer, usersContainer } from "../services/containers"
import { User } from "../type"
import getLocalISO from "../helpers/getLocalISO"
import { buildCurrentUserJobsQuery, QueryValidationError } from "../helpers/jobQueryBuilder"


export const getCurrentUser = async (
    req: Request,
    res: Response<User | {error:string}>
): Promise<void | Response<{error: string}>> => {
    try {
        if (!(req as any).user){
            return res.status(401).json({error: 'Unauthorized'})
        }
        const authUser = (req as any).user as AuthUser
        const { resource: user } = await usersContainer.item(
            authUser.userId, authUser.userId).read<User>()
    
        if (!user){
            return res.status(404).json({error: 'User not found'})
        }
    
        const { password, ...userWithoutPassword }:User = user
        res.json(userWithoutPassword)
    } catch (err) {
        console.error('Get profile error ', err)
        res.status(500).json({ error: 'Internal server error' })
    }
}


export const editCurrentUser = async (
    req: Request<{}, unknown, {firstName?: string, lastName?: string}>,
    res: Response<User | {error: string}>
): Promise<void | Response<{error: string}>> => {
    try {
        if (!(req as any).user){
            return res.status(401).json({error: 'Unauthorized'})
        }
        const  authUser: AuthUser = (req as any).user as AuthUser
        const { firstName, lastName /*, password, confirmPassword */ } = req.body
    
        const { resource: user } = await usersContainer.item(
            authUser.userId, authUser.userId).read<User>()
    
        if (!user){
            return res.status(404).json({error: 'User not found'})
        }
    
        if (firstName) user.firstName = firstName.trim()
        if (lastName) user.lastName = lastName.trim()
        user.updatedAt = getLocalISO()

        /*
        if (!password){
            return res.status(400).json({error: 'Password is required'})
        }
        else if (password != confirmPassword){
            return res.status(400).json({error: 'Passwords must be the same'})
        }
        else if (password === confirmPassword){
            user.password = password
        }
        else {
            return res.status(400).json({error: 'Invalid password'})
        }
        */
    
        await usersContainer.item(user.id, user.id).replace(user)
    
        const {password: _, ...userWithoutPassword}: User = user
        res.json(userWithoutPassword)
    } catch (err) {
        console.error('Update profile error:', err);
        res.status(500).json({ error: 'Internal server error' });
    }
}


export const getCurrentUserJobs = async (
    req: Request<{}, unknown, {}, {limit?: string, offset?: string, status?: string, sort?: string}>,
    res: Response<{jobs: any, count: number, total: number, limit: number, offset: number, hasMore: boolean} | {error: string}>
): Promise<void | Response<{error: string}>> => {
    try {
        if (!(req as any).user){
            return res.status(401).json({error: 'Unauthorized'})
        }
        const authUser: AuthUser = (req as any).user as AuthUser
        const { querySpec, countQuerySpec, limit, offset } = buildCurrentUserJobsQuery(authUser.userId, req.query)

        const [{ resources: jobs }, { resources: countResources }] = await Promise.all([
            jobsContainer.items.query(querySpec).fetchAll(),
            jobsContainer.items.query<number>(countQuerySpec).fetchAll(),
        ])

        const total = Number(countResources[0] ?? 0)
        const hasMore = offset + jobs.length < total

        res.json({ jobs, count: jobs.length, total, limit, offset, hasMore })
        
    } catch (err) {
        if (err instanceof QueryValidationError) {
            return res.status(400).json({ error: err.message })
        }
        console.error('Get user jobs error:', err);
        res.status(500).json({ error: 'Internal server error' });
    }
}


export const getStats = async (
req: Request,
res: Response<{stats: any} | {error: string}>
): Promise<void | Response<{error: string}>> => {
    try {
        if (!(req as any).user){
            return res.status(401).json({error: 'Unauthorized'})
        }
        const authUser: AuthUser = (req as any).user as AuthUser

        const queries = {
            total: `SELECT VALUE COUNT(1) FROM c WHERE c.userId = @userId`,
            pending: `SELECT VALUE COUNT(1) FROM c WHERE c.userId = @userId AND c.status = 'pending'`,
            scheduled: `SELECT VALUE COUNT(1) FROM c WHERE c.userId = @userId AND c.status = 'scheduled'`,
            completed: `SELECT VALUE COUNT(1) FROM c WHERE c.userId = @userId AND c.status = 'completed'`,
            failed: `SELECT VALUE COUNT(1) FROM c WHERE c.userId = @userId AND c.status = 'failed'`
        }

        const entries = await Promise.all(
            Object.entries(queries).map(async ([key, query]) => {
                const { resources } = await jobsContainer.items.query({
                    query,
                    parameters: [{ name: '@userId', value: authUser.userId }]
                }).fetchAll()
                return [key, resources[0] || 0] as const
            })
        )

        const stats: any = Object.fromEntries(entries)
        
        res.json(stats)
    } catch (err) {
        console.error('Get user stats error:', err);
        res.status(500).json({ error: 'Internal server error' });
    }
}
