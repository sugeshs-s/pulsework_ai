import axios from 'axios';

export interface ApiUser {
  id: number;
  name: string;
  email: string;
  phone: string;
  company: { name: string };
}

export const api = axios.create({
  baseURL: 'https://jsonplaceholder.typicode.com',
  timeout: 10000,
});

export const fetchUsers = async (): Promise<ApiUser[]> => {
  const { data } = await api.get<ApiUser[]>('/users');
  return data;
};
