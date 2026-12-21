import {SupportDetail} from "@/components/support/pages";
export default async function Page({params}:{params:Promise<{id:string}>}) {return <SupportDetail role="SHOPKEEPER" id={(await params).id}/>;}
