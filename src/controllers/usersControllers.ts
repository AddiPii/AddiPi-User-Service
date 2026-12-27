import { Request, Response } from 'express'
import { jobsContainer, usersContainer } from '../services/containers'
import type { Job, User } from '../type'
import getLocalISO from '../helpers/getLocalISO'
import { AuthUser } from '../middleware/mwTypes'
import {
    buildPaginatedUsersQuery,
    buildAdminUserJobsQuery,
    QueryValidationError,
} from '../helpers/jobQueryBuilder'


export const getAllUsers = async (
    req: Request<{}, unknown, {}, {sort?: string, limit?: string, offset?: string}>,
    res: Response<{error: string} | {users: Array<User>, count: number, total: number, limit: number, offset: number, hasMore: boolean}>
): Promise<void | Response<{error: string}>> => {
    try {
        const { querySpec, countQuerySpec, limit, offset } = buildPaginatedUsersQuery(req.query)

        const [{ resources: users }, { resources: countResources }] = await Promise.all([
            usersContainer.items.query<User>(querySpec).fetchAll(),
            usersContainer.items.query<number>(countQuerySpec).fetchAll(),
        ])

        const usersWithoutPassword: Array<User> = users.map((u: User): User => {
            const { password, ...userWithoutPassword } = u
            return userWithoutPassword
        })

        const total = Number(countResources[0] ?? 0)
        const hasMore = offset + usersWithoutPassword.length < total

        res.json({
            users: usersWithoutPassword,
            count: usersWithoutPassword.length,
            total,
            limit,
            offset,
            hasMore,
        })

    } catch (error) {
        if (error instanceof QueryValidationError) {
            return res.status(400).json({ error: error.message })
        }
        console.error('Get all users error ', error)
        res.status(500).json({ error: 'Internal server error' })
    }
}


export const getUserById = async (
    req: Request<{userId: string}>,
    res: Response<{error: string} | User>,
): Promise<void | Response<{error: string}>> => {
    try {
        const { userId }: {userId: string} = req.params
        const { resource: user } = await usersContainer.item(userId, userId).read<User>()

        if (!user){
            return res.status(404).json({error: 'User not found'})
        }

        const { password, ...userWithoutPassword }: User = user

        res.json(userWithoutPassword)
    } catch (err) {
        console.error('Get specific user error ', err)
        res.status(500).json({ error: 'Internal server error' })
    }
}


export const updateUserRole = async (
    req: Request<{userId: string}, unknown, {role: 'user' | 'admin'}, {}>,
    res: Response<{ error: string } | User>
):Promise<void | Response<{error: string}>> => {
    try {
        const { userId } = req.params
        const { role } = req.body

        if (!role || !['admin', 'user'].includes(role)) {
            return res.status(400).json({error: 'Invalid role'})
        }

        const { resource: user } = await usersContainer.item(userId, userId).read<User>()

        if (!user){
            return res.status(404).json({ error: 'User not found' })
        }

        user.role = role
        user.updatedAt = getLocalISO()

        await usersContainer.item(user.id, user.id).replace(user)

        const { password, ...userWithoutPassword }: User = user
        res.json(userWithoutPassword)
    } catch (err) {
        console.error('Update user role error ', err)
        res.status(500).json({ error: 'Internal server error' })
    }
}


export const updateUserRoleByParams = async (
    req: Request<{userId: string, role: 'user' | 'admin'}, unknown, {}, {}>,
    res: Response<{ error: string } | User>
):Promise<void | Response<{error: string}>> => {
    try {
        const { userId, role } = req.params
        
        if (!role || !['admin', 'user'].includes(role)) {
            return res.status(400).json({error: 'Invalid role'})
        }

        const { resource: user } = await usersContainer.item(userId, userId).read<User>()

        if (!user){
            return res.status(404).json({ error: 'User not found' })
        }

        user.role = role
        user.updatedAt = getLocalISO()

        await usersContainer.item(user.id, user.id).replace(user)

        const { password, ...userWithoutPassword }: User = user
        res.json(userWithoutPassword)
    } catch (err) {
        console.error('Update user role error ', err)
        res.status(500).json({ error: 'Internal server error' })
    }
}


export const deleteUser = async (
    req: Request<{ userId: string }>,
    res: Response<{ error: string } | { message: string }>
): Promise<void | Response<{error:string}>> => {
    try {
        const { userId } = req.params
        const authUser = (req as any).user as AuthUser
        
        if (userId.includes('@uwr.edu.pl')){
            if (userId === authUser.email){
                return res.status(400).json({ error: 'Cannot delete your own account' })
            }

            const query: string = `SELECT * FROM c WHERE c.email = @email`
            const parameters: Array<{name:string, value: string}> = [
                { name: '@email', value: userId }
            ] 
            const { resources: user } = await usersContainer.items.query({
                query,
                parameters
            }).fetchAll()

            await usersContainer.item(user[0].id, user[0].id).delete()
        }
        else{
            if (userId === authUser.userId){
                return res.status(400).json({ error: 'Cannot delete your own account' })
            }
        
            await usersContainer.item(userId, userId).delete()
        }
        
        res.json({ message: 'User deleted successfully' })
    } catch (err) {
        console.error('Delete user error ', err)
        res.status(500).json({ error: 'Internal server error' })
    }
}

export const getUserJobs = async (
    req: Request<{ userId: string }, unknown, {}, { sort?: string, limit?: string, offset?: string}>,
    res: Response<{ error: string } | { jobs: Array<Job>, count: number, total: number, limit: number, offset: number, hasMore: boolean }>
): Promise<void | Response<{error: string}>> => {
    try {
        const { userId } = req.params
        const { querySpec, countQuerySpec, limit, offset } = buildAdminUserJobsQuery(userId, req.query)

        const [{ resources: jobs }, { resources: countResources }] = await Promise.all([
            jobsContainer.items.query<Job>(querySpec).fetchAll(),
            jobsContainer.items.query<number>(countQuerySpec).fetchAll(),
        ])

        const total = Number(countResources[0] ?? 0)
        const hasMore = offset + jobs.length < total

        res.json({ jobs, count: jobs.length, total, limit, offset, hasMore })

    } catch (err) {
        if (err instanceof QueryValidationError) {
            return res.status(400).json({ error: err.message })
        }
        console.error('Get user\'s job error ', err)
        res.status(500).json({ error: 'Internal server error' })
    }
}

export const switchVerifyStatus = async (
    req: Request<{ userId: string }>,
    res: Response<{ error: string } | { message: string } | User >
): Promise<void | Response<{ error: string }>> => {
    
    try {
        const { userId } = req.params
        const { resource: user } = await usersContainer.item(userId, userId).read<User>()
        
        if (!user){
            return res.status(404).json({ error: 'User not found' })
        }

        const nextVerifyStatus = !user.isVerified

        user.isVerified = nextVerifyStatus
        user.updatedAt = getLocalISO()

        await usersContainer.item(userId, userId).replace(user)
        const { password, ...userWithoutPassword }: User = user

        res.json(userWithoutPassword)
    } catch (error) {
        res.status(500).json({ error: 'Internal server error in manually veryfing user' })
    }
}
