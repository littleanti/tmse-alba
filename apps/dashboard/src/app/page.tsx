import { redirect } from 'next/navigation';

// M0: 진입 시 로그인으로 이동(인증 골격). 실제 세션 검사는 M1.
export default function IndexPage() {
  redirect('/login');
}
