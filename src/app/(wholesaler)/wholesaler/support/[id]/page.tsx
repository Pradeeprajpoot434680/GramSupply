import {SupportDetail} from "@/components/support/pages";
export default async function Page({params}:{params:Promise<{id:string}>}) {return <SupportDetail role="WHOLESALER" id={(await params).id}/>;}
